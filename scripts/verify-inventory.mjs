import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const base='http://127.0.0.1:5173';
assert.equal((await fetch(`${base}/api/inventory?market=US`)).status,401);
const sign=await fetch(`${base}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});const cookie=sign.headers.get('set-cookie')?.split(';')[0];
for(const market of ['US','GB']){const r=await fetch(`${base}/api/inventory?market=${market}`,{headers:{cookie}});const data=await r.json();console.log({market,status:r.status,error:data.error,records:data.items?.length});if(!r.ok)continue;for(const i of data.items)assert.equal(i.onHand,i.available+i.reserved+i.unsellable);writeFileSync(`outputs/inventory-${market}.json`,JSON.stringify(data,null,2));console.log(data.items.reduce((t,i)=>({available:t.available+i.available,onHand:t.onHand+i.onHand,inbound:t.inbound+i.inboundWorking+i.inboundShipped+i.inboundReceiving}),{available:0,onHand:0,inbound:0}));}
