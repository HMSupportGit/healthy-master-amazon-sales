import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const base='http://127.0.0.1:5173';
assert.equal((await fetch(`${base}/api/exchange-rate?base=USD`)).status,401);
const sign=await fetch(`${base}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});
const cookie=sign.headers.get('set-cookie')?.split(';')[0];
assert.equal((await fetch(`${base}/api/exchange-rate?base=XXX`,{headers:{cookie}})).status,400);
for(const currency of ['USD','GBP']){
 const response=await fetch(`${base}/api/exchange-rate?base=${currency}`,{headers:{cookie}});
 const rate=await response.json();assert.equal(response.status,200,JSON.stringify(rate));assert.equal(rate.base,currency);assert.equal(rate.quote,'INR');assert.ok(rate.rate>0);console.log(rate);
}
for(const [market,currency,total] of [['US','USD',1022.20],['GB','GBP',55.96]]){
 const data=JSON.parse(readFileSync(`outputs/november-${market}.json`,'utf8'));
 assert.equal(data.currency,currency);assert.equal(data.days.length,30);
 assert.equal(data.days.reduce((sum,d)=>sum+Math.round(d.sales*100),0),Math.round(total*100));
}
const text=readFileSync('lib/november-reference.ts','utf8');
const rows=JSON.parse(text.match(/screenshotSales=(\[[^;]+\])/)[1]);
assert.equal(rows.reduce((sum,n)=>sum+Math.round(n*100),0),103619);
console.log('Passed: FX authorization, currency validation, USD/GBP rates, separate 30-day market totals, screenshot sum.');
