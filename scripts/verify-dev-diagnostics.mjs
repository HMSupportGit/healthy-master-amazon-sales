import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const puppeteer=createRequire(new URL('../../.qa/package.json',import.meta.url))('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
try{
 const page=await browser.newPage();
 await page.evaluateOnNewDocument(()=>{
  window.testErrors=[];window.mappingCalls=0;window.testSockets=[];
  window.addEventListener('unhandledrejection',e=>window.testErrors.push(String(e.reason)));
  // Reproduce a failed HMR connection without stopping the user's server.
  const OriginalSocket=WebSocket;
  window.WebSocket=class extends OriginalSocket{constructor(url,protocols){super(url,protocols);window.testSockets.push(this);}};
 });
 await page.goto('http://127.0.0.1:5173/signin-with-chatgpt?return_to=/',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForSelector('.market-tabs');
 const source=await page.evaluate(()=>fetch('/node_modules/vinext/dist/client/dev-error-overlay.js').then(r=>r.text()));
 assert.ok(source.includes('stack.includes("resolveBrowserStackTrace")'),'Mapper recursion guard is not served');
 await page.setOfflineMode(true);
 await page.evaluate(()=>{
  window.testSockets.forEach(socket=>socket.close());
  const original=window.fetch.bind(window);
  window.fetch=(url,options)=>{
   if(String(url).includes('/__vinext_original-stack-trace')){
    window.mappingCalls++;
    // Model an extension that leaks a second rejection from its fetch wrapper.
    const error=new Error('Injected extension fetch failure');
    error.stack='Error: Injected extension fetch failure\n at window.fetch (chrome-extension://test/frames_handler.js:1:1)\n at resolveBrowserStackTrace (http://127.0.0.1:5173/node_modules/vinext/dist/client/dev-error-overlay.js:759:26)';
    if(window.mappingCalls<5)Promise.reject(error);
    return Promise.reject(error);
   }
   return original(url,options);
  };
  Promise.reject(new Error('Original test app error remains visible'));
 });
 await page.waitForFunction(()=>window.mappingCalls>=1);
 await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,1000)));
 const result=await page.evaluate(()=>({calls:window.mappingCalls,errors:window.testErrors,overlay:document.querySelector('#__vinext_dev_error_overlay_root')?.shadowRoot?.textContent??document.querySelector('#__vinext_dev_error_overlay_root')?.textContent??''}));
 assert.equal(result.calls,1,'Overlay recursively requested its own source map');
 assert.ok(!result.errors.some(e=>e.includes("reading 'send'")),JSON.stringify(result.errors));
 assert.ok(result.errors.includes('Error: Original test app error remains visible'));
 assert.ok(await page.$('#__vinext_dev_error_overlay_root'),'Original error overlay was suppressed');
 await page.close();
 const clean=await browser.newPage();const errors=[];clean.on('pageerror',e=>errors.push(e.message));await clean.goto('http://127.0.0.1:5173/',{waitUntil:'domcontentloaded',timeout:60000});await clean.waitForSelector('.market-tabs');await clean.click('.market-tabs button:nth-child(3)');await clean.waitForSelector('.walmart-table tbody tr',{timeout:60000});assert.deepEqual(errors,[]);
 console.log('PASS: disconnected HMR, injected extension fetch rejection, one mapping attempt, original errors remain visible, clean dashboard and Walmart load.');
}finally{await browser.close();}
