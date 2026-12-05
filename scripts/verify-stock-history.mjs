import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'networkidle0'});
 const result=await page.evaluate(async()=>{
  const today=new Date().toISOString().slice(0,10),out=[];
  for(const [platform,market,path] of [['amazon','US','/api/inventory?market=US'],['walmart','US','/api/walmart?kind=inventory']]){
   const stock=await fetch(path).then(r=>r.json());const history=await fetch('/api/stock-history?'+new URLSearchParams({platform,market,start:today,end:today})).then(r=>r.json());out.push({platform,saved:stock.historySaved,stockCount:stock.items?.length,history});
  }
  const statement=await fetch('/api/walmart?kind=statement').then(r=>r.json());const missing=await fetch('/api/stock-history?platform=walmart&market=US&start=2026-11-01&end=2026-11-30').then(r=>r.json());return {out,statement,missing};
 });
 for(const r of result.out){assert.equal(r.saved,true);assert.ok(r.history.opening);assert.ok(r.history.closing);assert.equal(r.history.closing.items.length,r.stockCount);assert.ok(r.history.dates.length>0);}
 assert.equal(result.missing.opening,null);assert.equal(result.missing.closing,null);assert.equal(typeof result.statement.wpa,'number');
 await page.goto('http://127.0.0.1:5173/?platform=walmart&view=inventory',{waitUntil:'networkidle0'});
 await page.waitForFunction(()=>document.querySelector('.stock-comparison .ad-stat strong')?.textContent!=='Unavailable');
 assert.ok(await page.$('.stock-comparison tbody tr'));await page.screenshot({path:'.hallmark/shots/stock-history-desktop.png',fullPage:true});
 await page.evaluate(()=>{const e=document.querySelector('[aria-label="Stock starting date"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2026-11-01');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForFunction(()=>document.querySelector('.stock-comparison .ad-stat strong')?.textContent==='Unavailable');assert.equal(await page.$eval('.stock-comparison .section-heading button',b=>b.disabled),true);
 await page.setViewport({width:375,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'.hallmark/shots/stock-history-mobile.png',fullPage:true});
 await page.click('nav button:first-child');await page.waitForFunction(()=>document.querySelector('.advertising-panel')?.textContent.includes('Scheduled settlement:'));await page.screenshot({path:'.hallmark/shots/walmart-statement.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:'persistent snapshots for both accounts, exact missing-date handling, live statement, date controls, mobile layout',statement:result.statement,counts:result.out.map(r=>({platform:r.platform,rows:r.stockCount}))}));
}finally{await browser.close();}
