import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{
  window.pendingAmazon=[];window.rejections=[];window.addEventListener('unhandledrejection',e=>window.rejections.push(String(e.reason)));
  const original=window.fetch.bind(window);
  window.fetch=(url,options)=>/^\/api\/(orders|inventory)\?/.test(String(url))?new Promise((resolve,reject)=>{
   window.pendingAmazon.push({url:String(url),resolve:(data,status=200)=>resolve(new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})),reject});
   options?.signal?.addEventListener('abort',()=>reject(options.signal.reason));
  }):original(url,options);
 });
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'networkidle0'});
 await page.waitForFunction(()=>window.pendingAmazon.length>=1);
 await page.click('.market-tabs button:nth-child(2)');await page.waitForFunction(()=>window.pendingAmazon.some(p=>p.url.includes('/orders?market=GB')));
 await page.evaluate(()=>window.pendingAmazon.findLast(p=>p.url.includes('/orders?market=GB')).resolve({orderItems:42,orders:40,units:44,timeZone:'Europe/London'}));
 await page.waitForFunction(()=>document.querySelector('.orders-card strong')?.textContent==='42');
 await page.evaluate(()=>window.pendingAmazon.filter(p=>p.url.includes('/orders?market=US')).forEach(p=>p.resolve({orderItems:999,orders:999,units:999,timeZone:'UTC'})));
 await page.evaluate(()=>new Promise(r=>setTimeout(r,100)));assert.equal(await page.$eval('.orders-card strong',e=>e.textContent),'42');
 await page.click('.market-tabs button:first-child');await page.waitForFunction(()=>window.pendingAmazon.filter(p=>p.url.includes('/orders?market=US')).length>=2);
 await page.evaluate(()=>window.pendingAmazon.findLast(p=>p.url.includes('/orders?market=US')).resolve({error:'Test order failure'},503));
 await page.waitForFunction(()=>document.querySelector('.orders-card')?.textContent.includes('Test order failure'));
 await page.click('.orders-card .text-button');await page.waitForFunction(()=>window.pendingAmazon.filter(p=>p.url.includes('/orders?market=US')).length>=3);
 await page.click('nav button:nth-child(4)');await page.waitForFunction(()=>window.pendingAmazon.some(p=>p.url.includes('/inventory?market=US')));
 await page.evaluate(()=>window.pendingAmazon.findLast(p=>p.url.includes('/orders?')).reject(new Error('Unmounted orders failed')));
 await page.click('.market-tabs button:nth-child(2)');await page.waitForFunction(()=>window.pendingAmazon.some(p=>p.url.includes('/inventory?market=GB')));
 await page.evaluate(()=>window.pendingAmazon.findLast(p=>p.url.includes('/inventory?market=GB')).resolve({items:[],checkedAt:new Date().toISOString()}));
 await page.waitForFunction(()=>document.querySelector('.inventory-page')?.textContent.includes('No FBA inventory returned'));
 await page.evaluate(()=>window.pendingAmazon.findLast(p=>p.url.includes('/inventory?market=US')).reject(new Error('Stale inventory failed')));
 await page.evaluate(()=>new Promise(r=>setTimeout(r,100)));assert.equal(await page.$('.inventory-page [role="alert"]'),null);
 assert.deepEqual(await page.evaluate(()=>window.rejections),[]);assert.deepEqual(errors,[]);
 console.log('PASS: order market races, stale success, genuine errors/retry, unmount failures, inventory market races, no unhandled rejections.');
}finally{await browser.close();}
