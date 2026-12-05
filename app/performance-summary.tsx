import {BarChart3,ShoppingBag,Users} from 'lucide-react';
import type {SalesData} from '../lib/markets';

function Ring({value,label,detail,tone}:{value:number|null;label:string;detail:string;tone:string}){
 const bounded=Math.max(0,Math.min(100,value??0));
 return <div className={`performance-ring ${tone}`}><div className="ring-visual"><svg viewBox="0 0 120 120" aria-hidden="true"><circle className="ring-track" cx="60" cy="60" r="52"/><circle className="ring-fill" cx="60" cy="60" r="52" pathLength="100" strokeDasharray={`${bounded} 100`} transform="rotate(-90 60 60)"/></svg><strong>{value===null?'—':value.toFixed(1)}{value!==null&&<small>%</small>}</strong></div><h3>{label}</h3><span>{detail}</span></div>;
}
export default function PerformanceSummary({data,money,currency,loading}:{data:SalesData|null;money:(n:number)=>string;currency:string;loading:boolean}){
 const sales=data?.days.reduce((sum,d)=>sum+d.sales,0)??0;
 const units=data?.days.reduce((sum,d)=>sum+d.units,0)??0;
 const sessions=data?.days.reduce((sum,d)=>sum+d.sessions,0)??0;
 const active=data?.days.filter(d=>d.sales>0).length??0;
 const top=Math.max(0,...(data?.products.map(p=>p.sales)??[]));
 return <div className="performance-summary" aria-busy={loading}><section className="statistics-card"><div className="section-heading"><div><span className="eyebrow">PERFORMANCE</span><h2>Your business, at a glance</h2></div><BarChart3 size={22}/></div><div className="performance-rings"><Ring value={data&&sessions?units/sessions*100:null} label="Unit session rate" detail="Units ordered / sessions" tone="violet"/><Ring value={data&&data.days.length?active/data.days.length*100:null} label="Days with sales" detail={data?`${active} of ${data.days.length} reporting days`:'Waiting for your report'} tone="mint"/><Ring value={data&&sales?top/sales*100:null} label="Top product share" detail="Share of ordered sales" tone="amber"/></div></section><aside className="summary-side"><section className="sales-highlight main-stat"><span className="eyebrow">ORDERED PRODUCT SALES</span><strong>{data?money(sales):'—'}</strong><div><span>{data?`${data.start} — ${data.end}`:'Select dates and sync sales'}</span><span className="currency-tag">{currency}</span></div></section><section className="volume-card"><div><span className="volume-icon"><ShoppingBag size={20}/></span><span><small>Units ordered</small><strong>{data?units.toLocaleString():'—'}</strong></span></div><div><span className="volume-icon mint"><Users size={20}/></span><span><small>Sessions</small><strong>{data?sessions.toLocaleString():'—'}</strong></span></div></section></aside></div>;
}
