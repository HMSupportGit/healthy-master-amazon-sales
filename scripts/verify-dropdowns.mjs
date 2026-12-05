import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'networkidle0'});
 await page.goto('http://127.0.0.1:5173/?market=US&view=soh',{waitUntil:'networkidle0'});
 await page.waitForSelector('.inventory-page');
 assert.equal((await page.$$('nav button')).length,6);
 assert.ok(!(await page.$eval('nav',e=>e.textContent)).includes('SOH'));
 await page.click('button[aria-label="Marketplace"]');await page.waitForSelector('[role="menuitemradio"]');
 assert.equal((await page.$$('[role="menuitemradio"]')).length,5);
 await page.screenshot({path:'.hallmark/shots/dropdown-desktop.png',fullPage:false});
 await page.click('[role="menuitemradio"]:nth-child(4)');
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Marketplace"]')?.textContent.includes('United Kingdom'));
 await page.waitForSelector('button[aria-label="Stock filter"]');
 await page.click('button[aria-label="Stock filter"]');await page.waitForSelector('[role="menuitemradio"]');await page.keyboard.press('End');await page.waitForFunction(()=>document.activeElement?.textContent==='Inbound stock');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Stock filter"]')?.textContent.includes('Inbound stock'));
 await page.click('nav button:first-child');await page.waitForSelector('button[aria-label="Display currency"]');
 await page.click('button[aria-label="Display currency"]');await page.waitForSelector('[role="menuitemradio"]');await page.keyboard.press('End');await page.waitForFunction(()=>document.activeElement?.textContent.includes('Indian Rupee'));await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('button[aria-label="Display currency"]')?.textContent.includes('INR'));
 await page.setViewport({width:390,height:844});await page.click('button[aria-label="Marketplace"]');await page.waitForSelector('[role="menuitemradio"]');
 assert.ok(await page.evaluate(()=>{const r=document.querySelector('[role="menu"]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}));
 await page.screenshot({path:'.hallmark/shots/dropdown-mobile.png',fullPage:false});await page.keyboard.press('Escape');
 console.log('Passed: SOH removal and old-link redirect, market switching, keyboard stock/currency selection, mobile dropdown bounds.');
}finally{await browser.close();}
