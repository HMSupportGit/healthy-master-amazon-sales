import {readFileSync,writeFileSync} from 'node:fs';
let p='app/inventory-page.tsx',s=readFileSync(p,'utf8');s=s.replace('const body=await r.json();','const body=await r.json() as InventorySnapshot&{error?:string};');writeFileSync(p,s);
p='scripts/verify-market-ui.mjs';s=readFileSync(p,'utf8').replace("textContent==='65'","textContent==='74'");writeFileSync(p,s);
p='app/dashboard.tsx';s=readFileSync(p,'utf8');s=s.replace('FileClock,Package}', 'FileClock,Package,Warehouse,ClipboardList,Megaphone}');s=s.replace("v==='daily'?<CalendarDays size={24}/>:<FileClock", "v==='daily'?<CalendarDays size={24}/>:v==='inventory'?<Warehouse size={24}/>:v==='soh'?<ClipboardList size={24}/>:v==='ads'?<Megaphone size={24}/>:<FileClock");writeFileSync(p,s);
