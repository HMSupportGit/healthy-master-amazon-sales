import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const base='http://127.0.0.1:5173';
assert.equal((await fetch(`${base}/api/reports?market=US`)).status,401,'Anonymous API access must be denied');
const sign=await fetch(`${base}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});
const cookie=sign.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
assert.equal((await fetch(`${base}/api/reports?market=XX`,{headers:{cookie}})).status,400,'Unsupported marketplaces must be rejected');
const post=(body,origin=base)=>fetch(`${base}/api/reports`,{method:'POST',headers:{cookie,origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
assert.equal((await post({market:'US',start:'2026-11-02',end:'2026-12-01'},'https://example.com')).status,403,'Cross-origin report requests must be rejected');
for(const body of [{market:'US',start:'2026-02-30',end:'2026-03-01'},{market:'US',start:'2026-12-01',end:'2026-11-01'},{market:'US',start:'2026-99-01',end:'2026-12-01'}])assert.equal((await post(body)).status,400,'Invalid report dates must be rejected');
const secrets=readFileSync('.dev.vars','utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line.slice(line.indexOf('=')+1)));
let files=0;
function scan(dir){for(const file of readdirSync(dir,{withFileTypes:true})){const p=join(dir,file.name);if(file.isDirectory())scan(p);else {const bytes=readFileSync(p);files++;for(const secret of secrets)assert.equal(bytes.includes(Buffer.from(secret)),false,`A credential was found in a build file: ${p}`);}}}
scan('dist');
console.log(`Passed: anonymous access, marketplace validation, cross-origin protection, three invalid date cases, and credential scan across ${files} build files.`);
