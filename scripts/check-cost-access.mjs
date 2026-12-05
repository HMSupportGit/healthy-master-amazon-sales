import {readFileSync} from 'node:fs';
const c=Object.fromEntries(readFileSync('.dev.vars','utf8').trim().split(/\r?\n/).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),JSON.parse(l.slice(i+1))];}));
for(const region of ['NA','EU']){
 const tokenResponse=await fetch('https://api.amazon.com/auth/o2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:c.AMAZON_CLIENT_ID,client_secret:c.AMAZON_CLIENT_SECRET,refresh_token:c[`AMAZON_REFRESH_TOKEN_${region}`]})});
 const token=await tokenResponse.json();if(!tokenResponse.ok){console.log(region,'Authentication failed');continue;}
 for(const kind of ['fees','ads']){
  const url=kind==='fees'?`https://sellingpartnerapi-${region.toLowerCase()}.amazon.com/finances/2024-06-19/transactions?postedAfter=2026-11-02T00%3A00%3A00Z&postedBefore=2026-12-01T23%3A59%3A59Z`:`https://advertising-api${region==='EU'?'-eu':''}.amazon.com/v2/profiles`;
  const headers=kind==='fees'?{'x-amz-access-token':token.access_token,'User-Agent':'HealthyMasterSales/1.0 (Language=JavaScript)'}:{Authorization:`Bearer ${token.access_token}`,'Amazon-Advertising-API-ClientId':c.AMAZON_CLIENT_ID};
  const res=await fetch(url,{headers});const data=await res.json();
  console.log(JSON.stringify({region,kind,status:res.status,code:data.code??data.errors?.[0]?.code,transactions:data.payload?.transactions?.length,profiles:Array.isArray(data)?data.map(p=>({country:p.countryCode,currency:p.currencyCode})):undefined}));
 }
}
