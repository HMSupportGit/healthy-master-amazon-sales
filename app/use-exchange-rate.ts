'use client';
import {useEffect,useState,useCallback,useRef} from 'react';
type Rate={base:string;quote:string;rate:number;date:string;fetchedAt:string;source:string};
export function useExchangeRate(base:string){
 const [inr,setInr]=useState(false);const [rate,setRate]=useState<Rate|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(false);
 const generation=useRef(0);
 const refresh=useCallback(async()=>{const gen=++generation.current;setLoading(true);setError('');try{const r=await fetch(`/api/exchange-rate?base=${base}`,{cache:'no-store'});const d=await r.json() as Rate&{error?:string};if(!r.ok)throw new Error(d.error);if(gen===generation.current)setRate(d);}catch(e){if(gen===generation.current){setRate(null);setError((e as Error).message);}}finally{if(gen===generation.current)setLoading(false);}},[base]);
 useEffect(()=>{if(!inr)return;void refresh();const timer=setInterval(refresh,300000);return()=>{generation.current++;clearInterval(timer);};},[inr,refresh]);
 const active=inr&&rate?.base===base;return {inr,setInr,rate:rate?.base===base?rate:null,error,loading,refresh,currency:active?'INR':base,factor:active?rate.rate:1};
}
