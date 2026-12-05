export class WalmartError extends Error{constructor(public status:number,message:string){super(message);}}
let cachedToken:{token:string;expires:number}|null=null;
async function accessToken(){
 if(cachedToken&&cachedToken.expires>Date.now())return cachedToken.token;
 const config = process.env as unknown as {WALMART_CLIENT_ID?:string;WALMART_CLIENT_SECRET?:string};
 if(!config.WALMART_CLIENT_ID||!config.WALMART_CLIENT_SECRET)throw new WalmartError(503,'Walmart credentials are missing. Reload Config and restart the dashboard server.');
 const r=await fetch('https://marketplace.walmartapis.com/v3/token',{method:'POST',headers:{Authorization:`Basic ${btoa(`${config.WALMART_CLIENT_ID}:${config.WALMART_CLIENT_SECRET}`)}`,'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json','WM_QOS.CORRELATION_ID':crypto.randomUUID(),'WM_SVC.NAME':'Walmart Marketplace'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new WalmartError(r.status,'Walmart authentication failed. Check the server credentials.');
 const d=await r.json() as {access_token:string;expires_in:number};if(!d.access_token)throw new WalmartError(502,'Walmart did not return an access token.');cachedToken={token:d.access_token,expires:Date.now()+(Number(d.expires_in)||900)*1000-60000};return d.access_token;
}
async function get(path:string,retry=true):Promise<any>{
 const token=await accessToken();const r=await fetch(`https://marketplace.walmartapis.com${path}`,{headers:{'WM_SEC.ACCESS_TOKEN':token,'WM_QOS.CORRELATION_ID':crypto.randomUUID(),'WM_SVC.NAME':'Walmart Marketplace',Accept:'application/json'},signal:AbortSignal.timeout(25000)});
 if(r.status===401&&retry){cachedToken=null;return get(path,false);}if(!r.ok)throw new WalmartError(r.status,r.status===403?'Walmart denied access. Check this API key’s permissions.':r.status===429?'Walmart rate limit reached. Please retry shortly.':`Walmart request failed (${r.status}).`);return r.json();
}
const cache=new Map<string,{expires:number;value:any}>();
async function cached(key:string,load:()=>Promise<any>){const c=cache.get(key);if(c&&c.expires>Date.now())return c.value;const value=await load();if(cache.size>=12)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+60000});return value;}
const number=(v:unknown)=>{if(v===null||v===undefined||v===''||!Number.isFinite(Number(v)))throw new WalmartError(502,'Walmart returned an incomplete numeric field.');return Number(v);};
export function catalog(){return cached('catalog',async()=>{const items:any[]=[];for(let offset=0;offset<10000;){const d=await get(`/v3/items?limit=50&offset=${offset}`);if(!Array.isArray(d.ItemResponse))throw new WalmartError(502,'Walmart returned an invalid catalog response.');for(const i of d.ItemResponse)items.push({sku:i.sku,name:i.productName,itemId:i.itemId??i.wpid,status:i.publishedStatus,availability:i.availability,price:i.price?.amount??null,currency:i.price?.currency??null});offset+=d.ItemResponse.length;if(offset>=number(d.totalItems))return {items,checkedAt:new Date().toISOString()};if(!d.ItemResponse.length)break;}throw new WalmartError(502,'Catalog pagination did not complete.');});}
export function stock(){return cached('stock',async()=>{
 const rows:any[]=[];for(let offset=0;offset<10000;){const d=await get(`/v3/wfs/inventory?limit=50&offset=${offset}`);const page=d.payload?.inventory;if(!Array.isArray(page))throw new WalmartError(502,'Walmart returned an invalid WFS inventory response.');for(const i of page){const s=i.inventoryData;rows.push({sku:i.itemInformation.sku,name:i.itemInformation.itemName,source:'WFS',available:number(s.availableUnits),reserved:number(s.reservedUnits),onHand:number(s.onhandUnits),inbound:number(s.inboundUnits),status:s.stockStatus});}offset+=page.length;if(offset>=number(d.headers?.totalCount))break;if(!page.length||offset>=10000)throw new WalmartError(502,'WFS inventory pagination did not complete.');}
 let cursor:string|undefined;const seen=new Set<string>();do{const p=new URLSearchParams({limit:'50'});if(cursor)p.set('nextCursor',cursor);const d=await get(`/v3/inventories?${p}`);if(!Array.isArray(d.elements?.inventories))throw new WalmartError(502,'Walmart returned an invalid seller inventory response.');for(const i of d.elements.inventories)for(const node of i.nodes??[])rows.push({sku:i.sku,name:i.sku,source:`Seller · ${node.shipNode}`,available:number(node.availToSellQty?.amount),reserved:number(node.reservedQty?.amount),onHand:null,inbound:null,status:'Seller inventory'});cursor=d.meta?.nextCursor;if(cursor){if(seen.has(cursor)||seen.size>=200)throw new WalmartError(502,'Seller inventory pagination did not complete.');seen.add(cursor);}}while(cursor);
 return {items:rows,checkedAt:new Date().toISOString()};
 });}
export function orders(start:string,end:string){return cached(`orders:${start}:${end}`,async()=>{
 if(Date.parse(start)<Date.now()-180*86400000)throw new WalmartError(400,'Walmart order history is limited to the last 180 days. Choose a more recent start date.');
 const startMs=Date.parse(`${start}T00:00:00Z`),endMs=Date.parse(`${end}T00:00:00Z`)+86400000;
 const days=new Map<string,{date:string;orders:number;units:number;charges:number;cancelledUnits:number}>();const products=new Map<string,{sku:string;name:string;units:number;charges:number}>();let orderCount=0,lineCount=0,units=0,chargeCents=0,cancelledUnits=0;const ids=new Set<string>();
 for(const fulfillment of ['SellerFulfilled','WFSFulfilled','3PLFulfilled']){
  let path='/v3/orders?'+new URLSearchParams({limit:'200',shipNodeType:fulfillment,createdStartDate:new Date(startMs).toISOString(),createdEndDate:new Date(endMs).toISOString()});const seen=new Set<string>();
  while(path){const d=await get(path);const batch=d.list?.elements?.order;if(!Array.isArray(batch))throw new WalmartError(502,'Walmart returned an incomplete orders response.');
   for(const o of batch){const instant=number(o.orderDate);if(instant<startMs||instant>=endMs)continue;if(!o.purchaseOrderId)throw new WalmartError(502,'Missing Walmart purchase order identifier.');if(ids.has(o.purchaseOrderId))continue;ids.add(o.purchaseOrderId);orderCount++;
    const date=new Date(instant).toISOString().slice(0,10);const day=days.get(date)??{date,orders:0,units:0,charges:0,cancelledUnits:0};day.orders++;
    if(!Array.isArray(o.orderLines?.orderLine))throw new WalmartError(502,'Missing Walmart order lines.');
    for(const l of o.orderLines.orderLine){lineCount++;const qty=number(l.orderLineQuantity?.amount);let cents=0;const charges=l.charges?.charge;if(!Array.isArray(charges))throw new WalmartError(502,'Missing Walmart order charges.');for(const c of charges)if(c.chargeType==='PRODUCT'){if(c.chargeAmount?.currency!=='USD')throw new WalmartError(502,'Unexpected Walmart order currency.');cents+=Math.round(number(c.chargeAmount.amount)*100);}
     const cancelled=(l.orderLineStatuses?.orderLineStatus??[]).filter((x:any)=>x.status==='Cancelled').reduce((n:number,x:any)=>n+number(x.statusQuantity?.amount),0);
     units+=qty;chargeCents+=cents;cancelledUnits+=cancelled;day.units+=qty;day.charges+=cents;day.cancelledUnits+=cancelled;
     const p=products.get(l.item.sku)??{sku:l.item.sku,name:l.item.productName,units:0,charges:0};p.units+=qty;p.charges+=cents;products.set(p.sku,p);
    }days.set(date,day);
   }
   const cursor=d.list?.meta?.nextCursor;if(!cursor)break;if(seen.has(cursor)||seen.size>=100||ids.size>=10000)throw new WalmartError(502,'Too many Walmart orders. Select a shorter period; no partial totals are shown.');seen.add(cursor);if(!String(cursor).startsWith('?'))throw new WalmartError(502,'Unexpected Walmart order pagination format.');path='/v3/orders'+cursor;
  }
 }
 return {start,end,currency:'USD',timeZone:'UTC',orders:orderCount,orderItems:lineCount,units,charges:chargeCents/100,cancelledUnits,days:[...days.values()].map(d=>({...d,charges:d.charges/100})).sort((a,b)=>a.date.localeCompare(b.date)),products:[...products.values()].map(p=>({...p,charges:p.charges/100})).sort((a,b)=>b.charges-a.charges),checkedAt:new Date().toISOString()};
 });}

export function paymentStatement(){return cached('statement',async()=>{const d=await get('/v3/report/payment/statement');const t=d.payload?.transactionDetails,s=d.payload?.accountSummary;if(!t||!s)throw new WalmartError(502,'Walmart returned an incomplete payment statement.');const numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;const debit=numeric(t.saleAggregate?.netComm),credit=numeric(t.refundDetails?.netComm);return {wpa:numeric(t.partnerTxns?.wpa),wfs:numeric(t.wfs?.netPayable),commission:debit!==null&&credit!==null?Math.round((debit+credit)*100)/100:null,updated:s.lastUpdatedDate??null,settlement:s.scheduledSettlementDate??null,checkedAt:new Date().toISOString()};});}
