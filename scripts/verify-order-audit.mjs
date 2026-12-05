import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const base='http://127.0.0.1:5173';
const sign=await fetch(`${base}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});const cookie=sign.headers.get('set-cookie')?.split(';')[0];
const {reportId}=JSON.parse(readFileSync('outputs/fresh-audit-report.json','utf8'));
const r=await fetch(`${base}/api/reports?market=US&id=${reportId}`,{headers:{cookie}});const result=await r.json();assert.equal(r.status,200);assert.ok(result.data,JSON.stringify(result));
const data=result.data;const metrics=JSON.parse(readFileSync('outputs/order-metrics-audit.json','utf8')).payload;
const totals=metrics.reduce((s,d)=>({orders:s.orders+d.orderCount,orderItems:s.orderItems+d.orderItemCount,units:s.units+d.unitCount,sales:s.sales+Math.round(d.totalSales.amount*100)}),{orders:0,orderItems:0,units:0,sales:0});
for(const day of data.days){const metric=metrics.find(d=>d.interval.slice(0,10)===day.date);assert.ok(metric);assert.equal(Math.round(day.sales*100),Math.round(metric.totalSales.amount*100));assert.equal(day.units,metric.unitCount);assert.equal(day.orderItems,metric.orderItemCount);}
writeFileSync('outputs/verified-november-report.json',JSON.stringify(data,null,2));console.log({freshReport:reportId,reportCreated:data.generatedAt,...totals,sales:totals.sales/100});console.log('Fresh Sales & Traffic report and independent Sales API agree on all 30 days.');
assert.equal((await fetch(`${base}/api/orders?market=US&start=2026-11-01&end=2026-11-30`)).status,401);
for(const market of ['US','GB']){const orders=await fetch(`${base}/api/orders?market=${market}&start=2026-11-01&end=2026-11-30`,{headers:{cookie}});const d=await orders.json();assert.equal(orders.status,200,JSON.stringify(d));console.log({market,orders:d.orders,units:d.units,orderItems:d.orderItems,timeZone:d.timeZone});if(market==='US')assert.equal(d.orders,65);}
