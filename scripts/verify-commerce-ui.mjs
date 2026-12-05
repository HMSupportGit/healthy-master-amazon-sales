import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:1440,height:1000});
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'networkidle0'});await page.waitForSelector('.market-tabs button');
 const bounds=()=>page.$eval('.workspace',e=>{const r=e.getBoundingClientRect();return {x:r.x,width:r.width}});
 const before=await bounds();await page.click('[aria-label="Marketplace"]');await page.waitForSelector('[role="menuitemradio"]');assert.deepEqual(await bounds(),before,'Opening dropdown moves dashboard');
 await page.screenshot({path:'.hallmark/shots/commerce-dropdown.png'});await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Marketplace');
 await page.click('[aria-label="Display currency"]');await page.waitForSelector('[role="menuitemradio"]');await page.keyboard.press('End');await page.waitForFunction(()=>document.activeElement?.textContent.includes('Indian Rupee'));await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.fx-strip')?.textContent.includes('1 USD ='));
 await page.click('[aria-label="Display currency"]');await page.keyboard.press('Home');await page.waitForFunction(()=>document.activeElement?.textContent==='USD');await page.keyboard.press('Enter');
 await page.screenshot({path:'.hallmark/shots/commerce-amazon.png',fullPage:true});
 await page.click('.market-tabs button:nth-child(3)');await page.waitForSelector('.walmart-table tbody tr',{timeout:60000});assert.equal((await page.$$('main')).length,1);assert.equal((await page.$$('header.topbar')).length,1);assert.ok(page.url().includes('platform=walmart'));
 await page.screenshot({path:'.hallmark/shots/commerce-walmart.png',fullPage:true});await page.click('nav button:nth-child(3)');await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Walmart inventory'&&document.querySelectorAll('.walmart-table tbody tr').length>0,{timeout:60000});
 await page.click('.market-tabs button:nth-child(2)');await page.waitForSelector('.inventory-page');await page.click('nav button:first-child');await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='UK business overview');
 for(const width of [375,768,1024,1440]){await page.setViewport({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow ${width}`);const b=await bounds();await page.click('[aria-label="Marketplace"]');await page.waitForSelector('[role="menuitemradio"]');assert.deepEqual(await bounds(),b,`Dropdown shift ${width}`);assert.ok(await page.$eval('[role="menu"]',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}));await page.keyboard.press('Escape');if(width===375)await page.screenshot({path:'.hallmark/shots/commerce-mobile.png',fullPage:true});}
 await page.goto('http://127.0.0.1:5173/walmart',{waitUntil:'networkidle0'});await page.waitForSelector('.walmart-workspace');assert.ok(page.url().includes('platform=walmart'));assert.deepEqual(errors,[]);console.log('PASS: shared accounts, Walmart orders/inventory, UK switch, INR, dropdown geometry, Escape/focus, responsive widths, legacy redirect, no browser errors.');
}finally{await browser.close();}
