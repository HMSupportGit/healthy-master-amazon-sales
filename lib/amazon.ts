import { markets, reportType, type Market, type SalesData } from './markets';
import { saveSalesToDb } from './sales-cache';

type Secrets = {
  AMAZON_CLIENT_ID?:string;
  AMAZON_CLIENT_SECRET?:string;
  AMAZON_REFRESH_TOKEN_NA?:string;
  AMAZON_REFRESH_TOKEN_EU?:string;
  AMAZON_CLIENT_ID_IN?:string;
  AMAZON_CLIENT_SECRET_IN?:string;
  AMAZON_REFRESH_TOKEN_IN?:string;
};
type Report = {reportId:string; reportType:string; marketplaceIds?:string[]; processingStatus:string; reportDocumentId?:string; dataStartTime:string; dataEndTime:string; createdTime:string};
const tokenCache = new Map<string,{value:string; expires:number}>();
const documentCache = new Map<string,{value:SalesData; expires:number}>();
export class AmazonError extends Error {
  constructor(public status:number, message:string, public requestId?:string) {super(message);}
}
export function marketFor(code:string|null):Market {
  const m=markets.find(m=>m.code===code);
  if(!m) throw new AmazonError(400,'Choose a supported marketplace.');
  return m;
}
async function accessToken(region:string) {
  const cached=tokenCache.get(region);
  if(cached && cached.expires>Date.now()) return cached.value;
  const secrets = process.env as unknown as Secrets;
  const clientId = region==='IN' ? secrets.AMAZON_CLIENT_ID_IN : secrets.AMAZON_CLIENT_ID;
  const clientSecret = region==='IN' ? secrets.AMAZON_CLIENT_SECRET_IN : secrets.AMAZON_CLIENT_SECRET;
  const refresh = region==='IN' ? secrets.AMAZON_REFRESH_TOKEN_IN : region==='NA' ? secrets.AMAZON_REFRESH_TOKEN_NA : secrets.AMAZON_REFRESH_TOKEN_EU;
  if(!refresh || !clientId || !clientSecret) throw new AmazonError(503,`Amazon ${region==='IN'?'India ':''}credentials are not configured on this server.`);
  const response=await fetch('https://api.amazon.com/auth/o2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh,client_id:clientId,client_secret:clientSecret}),signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw new AmazonError(response.status,'Amazon authentication failed. Check the server credentials.');
  const data=await response.json() as {access_token:string;expires_in:number};
  tokenCache.set(region,{value:data.access_token,expires:Date.now()+(data.expires_in-120)*1000});
  return data.access_token;
}
export async function amazon<T>(region:string,path:string,body?:unknown):Promise<T> {
  const token=await accessToken(region);
  const endpointRegion = region==='IN' ? 'eu' : region.toLowerCase();
  const response=await fetch(`https://sellingpartnerapi-${endpointRegion}.amazon.com${path}`,{method:body?'POST':'GET',headers:{'x-amz-access-token':token,'User-Agent':'HealthyMasterSales/1.0 (Language=JavaScript)','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(25000)});
  if(!response.ok) {
    const message=response.status===403?'Amazon denied access to this report. Check the app roles and seller authorization.':response.status===429?'Amazon is limiting requests. Wait a minute, then retry.':`Amazon could not complete the request (${response.status}).`;
    throw new AmazonError(response.status,message,response.headers.get('x-amzn-RequestId')??undefined);
  }
  return response.json() as Promise<T>;
}
export async function listReports(m:Market) {
  const p=new URLSearchParams({reportTypes:reportType,marketplaceIds:m.id,pageSize:'30'});
  const data=await amazon<{reports:Report[]}>(m.region,`/reports/2021-06-30/reports?${p}`);
  return (data.reports??[]).filter(r=>r.marketplaceIds?.includes(m.id));
}
export function dates(start:unknown,end:unknown) {
  const valid=(s:unknown):s is string=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
  if(!valid(start)||!valid(end)||start>end) throw new AmazonError(400,'Choose a valid start and end date.');
  const span=(Date.parse(end)-Date.parse(start))/86400000;
  if(span>365 || Date.parse(end)>Date.now() || Date.parse(start)<Date.now()-730*86400000) throw new AmazonError(400,'Choose up to 366 days within the last two years, ending today or earlier.');
  return {start,end};
}
export async function createReport(m:Market,start:string,end:string) {
  const existing=await listReports(m);
  const matching=existing.find(r=>r.marketplaceIds?.length===1 && r.dataStartTime.slice(0,10)===start && r.dataEndTime.startsWith(`${end}T23:59:59`) && (['IN_QUEUE','IN_PROGRESS'].includes(r.processingStatus)||(r.processingStatus==='DONE'&&Date.now()-Date.parse(r.createdTime)<120000)));
  if(matching) return {reportId:matching.reportId,reused:true};
  return amazon<{reportId:string}>(m.region,'/reports/2021-06-30/reports',{reportType,marketplaceIds:[m.id],dataStartTime:`${start}T00:00:00Z`,dataEndTime:`${end}T23:59:59Z`,reportOptions:{dateGranularity:'DAY',asinGranularity:'SKU'}});
}
export async function getReport(m:Market,id:string) {
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(id)) throw new AmazonError(400,'Invalid report identifier.');
  const r=await amazon<Report>(m.region,`/reports/2021-06-30/reports/${id}`);
  if(r.reportType!==reportType || r.marketplaceIds?.length!==1 || r.marketplaceIds[0]!==m.id) throw new AmazonError(400,'This report must contain only the selected marketplace.');
  if(r.processingStatus!=='DONE' || !r.reportDocumentId) return {report:r,data:null};
  const cacheKey=`${m.code}:${id}`; const cached=documentCache.get(cacheKey);
  if(cached && cached.expires>Date.now()) return {report:r,data:cached.value};
  const doc=await amazon<{url:string;compressionAlgorithm?:string}>(m.region,`/reports/2021-06-30/documents/${encodeURIComponent(r.reportDocumentId)}`);
  const url=new URL(doc.url);
  if(url.protocol!=='https:') throw new AmazonError(502,'Amazon returned an invalid download URL.');
  const response=await fetch(url,{signal:AbortSignal.timeout(25000)});
  if(!response.ok || !response.body) throw new AmazonError(502,'The report download failed. Retry loading the report.');
  const stream=doc.compressionAlgorithm==='GZIP'?response.body.pipeThrough(new DecompressionStream('gzip')):response.body;
  // Cap decompressed reports to protect the Worker memory limit.
  const reader=stream.getReader(); const chunks:Uint8Array[]=[]; let size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>24*1024*1024){await reader.cancel();throw new AmazonError(413,'This report is too large. Request a shorter date range.');}chunks.push(value);}
  const raw=JSON.parse(await new Blob(chunks as BlobPart[]).text());
  if(raw.reportSpecification?.reportOptions?.dateGranularity && raw.reportSpecification.reportOptions.dateGranularity!=='DAY') throw new AmazonError(422,'This is an aggregated report. Use Sync sales to request a daily report for the exact period.');
  const finite=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x:0;
  const currency=raw.salesAndTrafficByDate?.find((x:any)=>x.salesByDate?.orderedProductSales?.currencyCode)?.salesByDate.orderedProductSales.currencyCode??m.currency;
  if(currency!==m.currency) throw new AmazonError(502,'The report currency does not match the selected marketplace.');
  const data:SalesData={currency,start:r.dataStartTime.slice(0,10),end:r.dataEndTime.slice(0,10),generatedAt:r.createdTime,reportId:id,
    days:(raw.salesAndTrafficByDate??[]).map((x:any)=>({date:x.date,sales:finite(x.salesByDate?.orderedProductSales?.amount),units:finite(x.salesByDate?.unitsOrdered),orderItems:finite(x.salesByDate?.totalOrderItems),sessions:finite(x.trafficByDate?.sessions),pageViews:finite(x.trafficByDate?.pageViews)})).sort((a:any,b:any)=>a.date.localeCompare(b.date)),
    products:(raw.salesAndTrafficByAsin??[]).map((x:any)=>({asin:x.childAsin??x.parentAsin??'',sku:x.sku??'',sales:finite(x.salesByAsin?.orderedProductSales?.amount),units:finite(x.salesByAsin?.unitsOrdered),sessions:finite(x.trafficByAsin?.sessions),conversion:finite(x.trafficByAsin?.unitSessionPercentage),buyBox:finite(x.trafficByAsin?.buyBoxPercentage)}))};
  if(documentCache.size>=5) documentCache.delete(documentCache.keys().next().value!);
  documentCache.set(cacheKey,{value:data,expires:Date.now()+300000});
  await saveSalesToDb(m.code, data);
  return {report:r,data};
}
