'use client';
import {useEffect,useState} from 'react';
import {ReceiptText,RefreshCw} from 'lucide-react';
import type {OrderMetrics} from '../lib/order-metrics';
export default function OrderCount({market,start,end}:{market:string;start:string;end:string}){
 const [data,setData]=useState<OrderMetrics|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(true);const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true;
  setData(null);setError('');setLoading(true);
  async function load(){
   try{
    // Consume late responses without aborting the instrumented fetch promise.
    // An obsolete request must not change data, errors or loading state.
    const response=await fetch(`/api/orders?${new URLSearchParams({market,start,end})}`);
    const result=await response.json() as OrderMetrics&{error?:string};
    if(!response.ok)throw new Error(result.error||'Orders are unavailable. Please retry.');
    if(active)setData(result);
   }catch(cause){
    if(active)setError(cause instanceof Error?cause.message:'Orders are unavailable. Please retry.');
   }finally{
    if(active)setLoading(false);
   }
  }
  void load();
  return()=>{active=false;};
 },[market,start,end,attempt]);
 return <section className="orders-card" aria-busy={loading}><div><span className="volume-icon"><ReceiptText size={21}/></span><div><span className="eyebrow">ORDER ITEMS</span><strong>{data?data.orderItems.toLocaleString():loading?'…':'—'}</strong></div></div><div className="orders-explanation"><span>{error||'Order items · Amazon Sales API'}</span>{data&&<small>{data.orders} orders · {data.units} units · {data.timeZone}</small>}{error&&<button type="button" className="text-button" onClick={()=>setAttempt(n=>n+1)}><RefreshCw size={14}/> Retry orders</button>}</div></section>;
}
