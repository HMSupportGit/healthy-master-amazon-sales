import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const root='http://127.0.0.1:5173';assert.equal((await fetch(`${root}/api/walmart?kind=catalog`)).status,401);
const sign=await fetch(`${root}/signin-with-chatgpt?return_to=/walmart`,{redirect:'manual'});const cookie=sign.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
assert.equal((await fetch(`${root}/api/walmart?kind=bad`,{headers:{cookie}})).status,400);
for(const kind of ['catalog','inventory','orders']){
 const r=await fetch(`${root}/api/walmart?kind=${kind}&start=2026-11-01&end=2026-11-30`,{headers:{cookie}});const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));assert.ok(data.checkedAt);
 if(kind==='orders'){assert.equal(Math.round(data.products.reduce((s,p)=>s+p.charges,0)*100),Math.round(data.charges*100));assert.equal(data.days.reduce((s,d)=>s+d.orders,0),data.orders);assert.ok(!JSON.stringify(data).match(/customerEmailId|shippingInfo|customerOrderId|purchaseOrderId/));console.log({kind,orders:data.orders,orderItems:data.orderItems,units:data.units,charges:data.charges,cancelledUnits:data.cancelledUnits});}else console.log({kind,rows:data.items.length,wfsAvailable:kind==='inventory'?data.items.filter(i=>i.source==='WFS').reduce((s,i)=>s+i.available,0):undefined});
 writeFileSync(`outputs/walmart-${kind}.json`,JSON.stringify(data,null,2));
}
console.log('Passed: auth, request validation, live endpoints, aggregation consistency, no customer details.');
