import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{
  window.pendingWalmart=[];window.rejections=[];
  window.addEventListener('unhandledrejection',e=>window.rejections.push(String(e.reason)));
  const original=window.fetch.bind(window);
  window.fetch=(url,options)=>String(url).startsWith('/api/walmart?')?new Promise((resolve,reject)=>{
   window.pendingWalmart.push({url:String(url),resolve:(data,status=200)=>resolve(new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})),reject});
   options?.signal?.addEventListener('abort',()=>reject(options.signal.reason));
  }):original(url,options);
 });
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/?platform=walmart',{waitUntil:'networkidle0'});
 await page.waitForSelector('.walmart-workspace');await page.waitForFunction(()=>window.pendingWalmart.length===1);
 await page.click('nav button:nth-child(2)');await page.waitForFunction(()=>window.pendingWalmart.length===2);
 await page.click('nav button:nth-child(3)');await page.waitForFunction(()=>window.pendingWalmart.length===3);
 await page.evaluate(()=>window.pendingWalmart[2].resolve({checkedAt:new Date().toISOString(),items:[{sku:'CURRENT',name:'Current inventory',source:'WFS',available:7,reserved:0,onHand:7,inbound:0,status:'Available'}]}));
 await page.waitForFunction(()=>document.querySelector('.walmart-table')?.textContent.includes('Current inventory'));
 await page.evaluate(()=>{window.pendingWalmart[1].resolve({checkedAt:new Date().toISOString(),items:[{sku:'OLD',name:'Stale catalog'}]});window.pendingWalmart[0].reject(new Error('Stale request failed'));});
 await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,100)));
 assert.ok((await page.$eval('.walmart-table',e=>e.textContent)).includes('Current inventory'));assert.equal(await page.$('[role="alert"]'),null);
 await page.click('.walmart-workspace .filterbar button.primary');await page.waitForFunction(()=>window.pendingWalmart.length===4);
 await page.evaluate(()=>window.pendingWalmart[3].resolve({error:'Test service failure'},503));await page.waitForFunction(()=>document.querySelector('[role="alert"]')?.textContent==='Test service failure');
 await page.click('.walmart-workspace .filterbar button.primary');await page.waitForFunction(()=>window.pendingWalmart.length===5);
 await page.click('.market-tabs button:first-child');await page.waitForSelector('[aria-label="Marketplace"]');
 await page.evaluate(()=>window.pendingWalmart[4].reject(new Error('Unmounted request failed')));
 await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,100)));
 assert.deepEqual(await page.evaluate(()=>window.rejections),[]);assert.deepEqual(errors,[]);
 console.log('PASS: rapid view changes, out-of-order responses, stale failures, real API error/retry, unmount during request, no unhandled rejections.');
}finally{await browser.close();}
