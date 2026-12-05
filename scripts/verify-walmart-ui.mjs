import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/walmart',{waitUntil:'networkidle0'});
 await page.waitForSelector('.walmart-workspace');await page.waitForSelector('.walmart-table tbody tr');
 assert.ok((await page.$eval('.inventory-stats',e=>e.textContent)).includes('144'));
 await page.screenshot({path:'.hallmark/shots/walmart-overview.png',fullPage:true});
 await page.click('[aria-label="Walmart currency"]');await page.waitForSelector('[role="menuitemradio"]');await page.keyboard.press('End');await page.waitForFunction(()=>document.activeElement?.textContent.includes('Indian Rupee'));await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.fx-strip')?.textContent.includes('1 USD ='));
 await page.click('nav button:nth-child(2)');await page.waitForSelector('.walmart-table tbody tr');assert.equal((await page.$$('.walmart-table tbody tr')).length,12);
 await page.click('nav button:nth-child(3)');await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Walmart inventory'&&document.querySelectorAll('.walmart-table tbody tr').length===15);
 const client=await browser.target().createCDPSession();await client.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:resolve('outputs'),eventsEnabled:true});let filename='';client.on('Browser.downloadWillBegin',e=>filename=e.suggestedFilename);const done=new Promise((res,rej)=>{const timer=setTimeout(()=>rej(new Error('CSV download timeout')),10000);client.on('Browser.downloadProgress',e=>{if(e.state==='completed'){clearTimeout(timer);res(e);}});});await page.click('.page-heading button');await done;assert.ok(filename.startsWith('walmart-US-inventory'));assert.ok(readFileSync(resolve('outputs',filename),'utf8').includes('Fulfillment source'));
 await page.setViewport({width:390,height:844});await page.screenshot({path:'.hallmark/shots/walmart-mobile.png',fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.click('.market-tabs button:first-child');await page.waitForSelector('[aria-label="Marketplace"]');assert.equal(await page.$eval('.market-tabs button:first-child',e=>e.getAttribute('aria-pressed')),'true');
 console.log('Passed: live Walmart overview, INR, catalog, WFS/seller inventory, CSV export, mobile layout, return to Amazon.');
}finally{await browser.close();}
