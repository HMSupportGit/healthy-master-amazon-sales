import {readFileSync,writeFileSync} from 'node:fs';
let p='app/colorful.css';let s=readFileSync(p,'utf8').replace('repeat(3,minmax(0,1fr)))','repeat(3,minmax(0,1fr))');writeFileSync(p,s);
p='app/dashboard.tsx';s=readFileSync(p,'utf8').replace('Warehouse,ClipboardList,Megaphone','Warehouse,Megaphone');writeFileSync(p,s);
