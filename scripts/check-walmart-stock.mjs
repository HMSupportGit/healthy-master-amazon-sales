import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const c=Object.fromEntries(readFileSync('.dev.vars','utf8').trim().split(/\r?\n/).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),JSON.parse(l.slice(i+1))];}));
if(!c.WALMART_CLIENT_ID||!c.WALMART_CLIENT_SECRET)throw new Error('Walmart credentials missing.');
const common={'WM_QOS.CORRELATION_ID':randomUUID(),'WM_SVC.NAME':'Walmart Marketplace','Accept':'application/json'};
const r=await fetch('https://marketplace.walmartapis.com/v3/token',{method:'POST',headers:{...common,Authorization:'Basic '+Buffer.from(`${c.WALMART_CLIENT_ID}:${c.WALMART_CLIENT_SECRET}`).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(20000)});
const d=await r.json();console.log(JSON.stringify({stage:'authentication',status:r.status,tokenIssued:!!d.access_token,errorCodes:d.error?.map?.(e=>e.code)??d.error?.code??(typeof d.error==='string'?d.error:undefined)}));
if(!r.ok||!d.access_token)process.exitCode=1;
else for(const [stage,path] of [['wfs','/v3/wfs/inventory?limit=50&offset=0'],['items','/v3/items?limit=1'],['inventory','/v3/inventories?limit=1'],['orders','/v3/orders?limit=1&createdStartDate=2026-11-01T00%3A00%3A00Z&createdEndDate=2026-11-30T23%3A59%3A59Z']]){
 const res=await fetch('https://marketplace.walmartapis.com'+path,{headers:{...common,'WM_QOS.CORRELATION_ID':randomUUID(),'WM_SEC.ACCESS_TOKEN':d.access_token},signal:AbortSignal.timeout(25000)});const b=await res.json();console.log(JSON.stringify({stage,status:res.status,topLevelFields:Object.keys(b),errorCodes:b.error?.map?.(e=>e.code)??b.error?.code}));
 if(stage==='wfs')console.log(JSON.stringify(b));
 if(stage==='inventory')console.log(JSON.stringify({meta:b.meta,elements:b.elements}));
 if(stage==='items')console.log(JSON.stringify({totalItems:b.totalItems,itemFields:Object.keys(b.ItemResponse?.[0]??{})}));
 if(stage==='orders'){const order=b.list?.elements?.order?.[0];console.log(JSON.stringify({meta:b.list?.meta,orderFields:Object.keys(order??{}),orderDate:order?.orderDate,lines:order?.orderLines?.orderLine?.map(l=>({lineNumber:l.lineNumber,item:l.item,charges:l.charges,orderLineQuantity:l.orderLineQuantity,statuses:l.orderLineStatuses?.orderLineStatus?.map(s=>({status:s.status,statusQuantity:s.statusQuantity}))}))}));}
}
