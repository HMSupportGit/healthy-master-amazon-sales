import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:1440,height:1000});
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'networkidle0'});
 await page.goto('http://127.0.0.1:5173/?platform=walmart&view=reports&start=2026-11-01&end=2026-11-30',{waitUntil:'networkidle0'});await page.waitForSelector('.walmart-report tbody tr',{timeout:60000});
 assert.equal(await page.$eval('nav [aria-current="page"]',e=>e.textContent),'Reports');
 const check=await page.$eval('.walmart-report',e=>{const rows=[...e.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.textContent));return {rows,totals:[...e.querySelector('tfoot tr').cells].map(c=>c.textContent)};});
 assert.equal(check.rows.length,30);for(const col of [1,2,3])assert.equal(check.rows.reduce((n,r)=>n+Number(r[col]),0),Number(check.totals[col]));
 const cents=v=>Math.round(Number(v.replace(/[^\d.]/g,''))*100);assert.equal(check.rows.reduce((n,r)=>n+cents(r[4]),0),cents(check.totals[4]));
 await page.evaluate(()=>{const orig=URL.createObjectURL;URL.createObjectURL=function(blob){window.csvBlob=blob;return orig.call(this,blob)};});await page.click('.page-heading button');const csv=await page.evaluate(()=>window.csvBlob.text());assert.ok(csv.includes('Date (UTC)'));assert.ok(csv.includes('2026-11-30'));assert.equal(csv.split('\r\n').length,31);
 await page.screenshot({path:'.hallmark/shots/walmart-reports.png',fullPage:true});
 await page.click('[aria-label="Walmart currency"]');await page.waitForSelector('[role="menuitemradio"]');await page.keyboard.press('End');await page.waitForFunction(()=>document.activeElement?.textContent.includes('Indian Rupee'));await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.walmart-report thead')?.textContent.includes('INR'));
 await page.setViewport({width:375,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.walmart-report');assert.equal(await page.$eval('nav [aria-current="page"]',e=>e.textContent),'Reports');assert.deepEqual(errors,[]);
 console.log('PASS: Reports navigation/deep link/reload, 30 daily rows, reconciled totals, CSV, INR, mobile overflow.');
}finally{await browser.close();}
