import {readFileSync,writeFileSync} from 'node:fs';
const p='app/dashboard.tsx';let s=readFileSync(p,'utf8').replace('<InventoryPage key={market} market={market}/>','<InventoryPage key={`${market}:inventory`} market={market}/>').replace('<InventoryPage key={market} market={market} soh/>','<InventoryPage key={`${market}:soh`} market={market} soh/>');writeFileSync(p,s);
