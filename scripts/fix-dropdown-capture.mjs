import {readFileSync,writeFileSync} from 'node:fs';
let p='scripts/verify-dropdowns.mjs';let s=readFileSync(p,'utf8').replaceAll('fullPage:true','fullPage:false').replace("await page.evaluate(()=>[...document.querySelectorAll('[role=\"option\"]')].find(e=>e.textContent.includes('United Kingdom')).click());","await page.click('[role=\"option\"]:nth-child(4)');");writeFileSync(p,s);
