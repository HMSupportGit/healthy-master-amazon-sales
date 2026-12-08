'use client';
import StockComparison from './stock-comparison';
import StockLedger from './stock-ledger';
import {useEffect,useMemo,useState} from 'react';
import {Download,RefreshCw,Search,Package,Warehouse,Truck,TriangleAlert} from 'lucide-react';
import Dropdown from './dropdown';
import type {InventorySnapshot} from '../lib/inventory';
export default function InventoryPage({market}:{market:string}){
 const [data,setData]=useState<InventorySnapshot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[attempt,setAttempt]=useState(0),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[threshold,setThreshold]=useState(10);
 useEffect(()=>{
  let active=true;
  setData(null);setError('');setBusy(true);
  async function load(){
   try{
    // Consume late responses without aborting the instrumented fetch promise.
    // An obsolete request must not change data, errors or loading state.
    const response=await fetch(`/api/inventory?market=${market}${attempt?'&refresh=1':''}`);
    const result=await response.json() as InventorySnapshot&{error?:string};
    if(!response.ok)throw new Error(result.error||'Inventory is unavailable. Please retry.');
    if(active)setData(result);
   }catch(cause){
    if(active)setError(cause instanceof Error?cause.message:'Inventory is unavailable. Please retry.');
   }finally{
    if(active)setBusy(false);
   }
  }
  void load();
  return()=>{active=false;};
 },[market,attempt]);
 const items=useMemo(()=>data?.items.filter(i=>`${i.sku} ${i.asin} ${i.name}`.toLowerCase().includes(query.toLowerCase())&&(filter==='all'||filter==='out'&&i.available===0||filter==='low'&&i.available>0&&i.available<=threshold||filter==='inbound'&&i.inboundWorking+i.inboundReceiving+i.inboundShipped>0))??[],[data,query,filter,threshold]);
 const totals=data?.items.reduce((a,i)=>({available:a.available+i.available,onHand:a.onHand+i.onHand,inbound:a.inbound+i.inboundWorking+i.inboundShipped+i.inboundReceiving,low:a.low+(i.available<=threshold?1:0)}),{available:0,onHand:0,inbound:0,low:0});
 function exportCSV(){if(!data)return;const rows=[['Snapshot UTC','Marketplace','SKU','ASIN','FNSKU','Product','Condition','Available','Reserved','Unsellable','SOH (available + reserved + unsellable)','Researching (excluded from SOH)','Inbound working','Inbound shipped','Inbound receiving','Amazon total quantity','Last updated'],...items.map(i=>[data.checkedAt,market,i.sku,i.asin,i.fnsku,i.name,i.condition,i.available,i.reserved,i.unsellable,i.onHand,i.researching,i.inboundWorking,i.inboundShipped,i.inboundReceiving,i.total,i.updated])];const safe=(v:unknown)=>'"'+String(v).replace(/^[=+@-]/,"'").replaceAll('"','""')+'"';const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`inventory-${market}-${data.checkedAt.slice(0,10)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <div className="inventory-page"><div className="section-heading"><div><h2>Inventory tracker</h2><p>Current FBA snapshot for {market==='GB'?'UK':market}. Independent of the sales date filter.</p></div><div className="inventory-actions"><button className="button secondary" disabled={busy} onClick={()=>setAttempt(n=>n+1)}><RefreshCw size={16}/>Refresh stock</button><button className="button primary" disabled={!data||!items.length} onClick={exportCSV}><Download size={16}/>Export inventory CSV</button></div></div>
 <StockComparison platform="amazon" market={market} revision={data?.checkedAt} saved={(data as (InventorySnapshot&{historySaved?:boolean})|null)?.historySaved}/>
 <StockLedger market={market} items={data?.items??[]}/><div className="inventory-stats">{[{name:'Available to sell',value:totals?.available,icon:Package},{name:'Stock on hand',value:totals?.onHand,icon:Warehouse},{name:'Inbound units',value:totals?.inbound,icon:Truck},{name:`Low / out of stock SKUs`,value:totals?.low,icon:TriangleAlert}].map((s,i)=><div key={s.name} className={`inventory-stat tone-${i}`}><s.icon size={24}/><span>{s.name}</span><strong>{s.value?.toLocaleString()??'—'}</strong></div>)}</div>
 <div className="stock-definition"><strong>Stock coverage</strong><p>SOH = available + reserved + unsellable FBA units. Researching stock is uncertain and shown separately; inbound stock is excluded. This is a current quantity report, not historical month-end stock or inventory valuation. Merchant warehouse and AWD inventory are not included.</p>{data&&<small>Snapshot: {new Date(data.checkedAt).toLocaleString()} · {data.items.length} SKU records · All pages loaded</small>}</div>
 {error?<div className="message error" role="alert">{error}</div>:busy?<div className="empty"><h3>Loading Amazon inventory…</h3><p>Fetching all SKU records and stock details.</p></div>:<section className="product-section"><div className="table-tools"><label className="search-box"><Search size={17}/><input aria-label="Search inventory" placeholder="Search product, SKU or ASIN" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="select-shell"><Dropdown label="Stock filter" value={filter} onChange={setFilter} options={[{value:"all",label:"All stock"},{value:"low",label:"Low stock"},{value:"out",label:"Out of stock"},{value:"inbound",label:"Inbound stock"}]}/></div><label className="stock-threshold">Low stock threshold<input aria-label="Low stock threshold" type="number" min="0" max="100000" value={threshold} onChange={e=>setThreshold(Math.max(0,Math.min(100000,Number(e.target.value)||0)))}/></label></div><div className="table-scroll" tabIndex={0}><table><thead><tr><th>Product / SKU</th><th>Status</th><th>Available</th><th>Reserved</th><th>Unsellable</th><th>SOH</th><th>Researching</th><th>Inbound</th><th>Updated</th></tr></thead><tbody>{items.map((i,n)=><tr key={`${i.sku}:${i.fnsku}:${n}`}><td><div className="stock-product"><strong>{i.name}</strong><small>{i.sku} · {i.asin}</small></div></td><td><span className={`stock-status ${i.available===0?'out':i.available<=threshold?'low':'good'}`}>{i.available===0?'Out of stock':i.available<=threshold?'Low stock':'In stock'}</span></td><td>{i.available}</td><td>{i.reserved}</td><td>{i.unsellable}</td><td><strong>{i.onHand}</strong></td><td>{i.researching}</td><td>{i.inboundWorking+i.inboundShipped+i.inboundReceiving}</td><td>{i.updated?new Date(i.updated).toLocaleDateString():'Unavailable'}</td></tr>)}</tbody></table></div>{!items.length&&<div className="empty"><h3>{data?.items.length?'No matching stock':'No FBA inventory returned'}</h3><p>{data?.items.length?'Change your search or stock filter.':'This marketplace has no FBA inventory records in the response.'}</p></div>}<div className="pagination">{items.length} of {data?.items.length??0} SKU records. CSV exports the filtered rows shown.</div></section>}
 </div>;
}
