import { getChatGPTUser } from '../../chatgpt-auth';
import { AmazonError, marketFor, dates, listReports, createReport, getReport } from '../../../lib/amazon';
import { readSalesFromDb } from '../../../lib/sales-cache';
export const dynamic='force-dynamic';
function json(data:unknown,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store'}});}
function failure(e:unknown){return e instanceof AmazonError?json({error:e.message,requestId:e.requestId},e.status):json({error:'Unable to reach Amazon. Please retry.'},502);}
function isSameOrigin(request:Request):boolean{
  const origin=request.headers.get('origin');
  if(!origin)return false;
  try{
    const originUrl=new URL(origin);
    if(originUrl.protocol!=='http:'&&originUrl.protocol!=='https:')return false;
    const forwardedHost=request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host=forwardedHost||request.headers.get('host')||new URL(request.url).host;
    if(originUrl.host!==host)return false;
    const forwardedProto=request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if(forwardedProto&&originUrl.protocol!==`${forwardedProto}:`)return false;
    return true;
  }catch{
    return false;
  }
}
export async function GET(request:Request){
  if(!await getChatGPTUser())return json({error:'Sign in to view your Amazon reports.'},401);
  try {
    const u=new URL(request.url);
    const m=marketFor(u.searchParams.get('market'));
    const id=u.searchParams.get('id');
    if(id) return json(await getReport(m,id));
    const s=u.searchParams.get('start'), e=u.searchParams.get('end');
    const cachedData = s && e ? await readSalesFromDb(m.code, s, e) : null;
    return json({reports:await listReports(m), cachedData, checkedAt:new Date().toISOString()});
  }catch(e){return failure(e);}
}
export async function POST(request:Request){
  if(!await getChatGPTUser())return json({error:'Sign in to sync your Amazon reports.'},401);
  if(!isSameOrigin(request))return json({error:'Invalid request origin.'},403);
  try {const body=await request.json() as {market:string;start:string;end:string};const m=marketFor(body.market);const {start,end}=dates(body.start,body.end);return json(await createReport(m,start,end));}catch(e){return failure(e);}
}
