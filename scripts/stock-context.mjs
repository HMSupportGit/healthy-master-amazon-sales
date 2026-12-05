import {readFileSync,writeFileSync} from 'node:fs';
const p='app/dashboard.tsx';let s=readFileSync(p,'utf8').replace('<main className="workspace">','<main className="workspace" data-view={view}>');writeFileSync(p,s);
