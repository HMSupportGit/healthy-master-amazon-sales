import {readFileSync,writeFileSync} from 'node:fs';
let p='app/order-count.tsx',s=readFileSync(p,'utf8');s=s.replace('NUMBER OF ORDERS','ORDER ITEMS').replace('data.orders.toLocaleString()','data.orderItems.toLocaleString()').replace('Actual order count · Amazon Sales API','Order items · Amazon Sales API').replace('{data.orderItems} order items','{data.orders} orders');writeFileSync(p,s);
p='app/dashboard.tsx';s=readFileSync(p,'utf8');s=s.replace("import CostPanel from './cost-panel';","import AdvertisingPanel from './advertising-panel';\nimport InventoryPage from './inventory-page';");
s=s.replace("type View='overview'|'products'|'reports'|'daily';","type View='overview'|'products'|'reports'|'daily'|'inventory'|'soh'|'ads';\nconst viewLabels:Record<View,string>={overview:'Overview',products:'Products',daily:'Daily ledger',reports:'Reports',inventory:'Inventory',soh:'SOH report',ads:'Advertising'};");
s=s.replaceAll("['overview','products','daily','reports']","['overview','products','daily','inventory','soh','ads','reports']");
s=s.replace("{v==='overview'?'Overview':v==='products'?'Products':v==='daily'?'Daily ledger':'Reports'}","{viewLabels[v]}");
s=s.replace("view==='daily'?'Daily sales ledger':'Report center'","view==='daily'?'Daily sales ledger':view==='inventory'?'Inventory tracker':view==='soh'?'Stock on hand report':view==='ads'?'Advertising performance':'Report center'");
s=s.replace("view==='daily'?'Day-by-day sales, with your reference sheet alongside.':'Request, track and open your sales reports.'","view==='daily'?'Day-by-day sales from Amazon.':view==='inventory'||view==='soh'?'Know what is available, reserved and on its way.':view==='ads'?'Spend and attributed purchases for your marketplace.':'Request, track and open your sales reports.'");
const a=s.indexOf("{market==='US'&&data?.start==='2026-11-01'");const b=s.indexOf('<PerformanceSummary',a);if(a>=0&&b>=0)s=s.slice(0,a)+s.slice(b);
s=s.replace('<CostPanel ','<AdvertisingPanel ');
s=s.replace(" {view==='products'&&table}"," {view==='products'&&table}\n {view==='inventory'&&<InventoryPage key={market} market={market}/>}\n {view==='soh'&&<InventoryPage key={market} market={market} soh/>}\n {view==='ads'&&<AdvertisingPanel key={`${market}:${start}:${end}`} market={market} start={start} end={end} currency={m.currency} displayCurrency={fx.currency} factor={fx.factor}/>}");
// Stock is a current snapshot: avoid presenting the sales date filter or sales export as stock controls.
s=s.replace('<button type="button" className="button secondary" onClick={exportCSV}',"{!['inventory','soh','ads'].includes(view)&&<button type=\"button\" className=\"button secondary\" onClick={exportCSV}");
s=s.replace('Export CSV</button></div>','Export CSV</button>}</div>');
s=s.replace('<div className="date-range"><CalendarDays',"{!['inventory','soh'].includes(view)&&<div className=\"date-range\"><CalendarDays");
s=s.replace('</div><label className="market-picker currency-picker">','</div>}<label className="market-picker currency-picker">');
s=s.replace('<div className="period-presets"',"{!['inventory','soh','ads'].includes(view)&&<div className=\"period-presets\"");
s=s.replace('</div><div className="sync-controls">','</div>}{![\'inventory\',\'soh\',\'ads\'].includes(view)&&<div className="sync-controls">');
s=s.replace("'Sync sales'}</button></div></div>","'Sync sales'}</button></div>}</div>");
writeFileSync(p,s);
// The user has accepted API data; remove the obsolete reference-sheet comparison from the daily ledger.
p='app/daily-sales.tsx';s=readFileSync(p,'utf8');s=s.replace("const compare=market==='US'&&data?.start==='2026-11-01'&&data?.end==='2026-11-30';","const compare=false;");writeFileSync(p,s);
