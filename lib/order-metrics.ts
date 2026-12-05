import {amazon,AmazonError} from './amazon';
import type {Market} from './markets';
export type OrderMetrics={orders:number;orderItems:number;units:number;sales:number;currency:string;timeZone:string;checkedAt:string;days:{date:string;orders:number;orderItems:number;units:number;sales:number}[]};
const zones:Record<string,string>={US:'America/Los_Angeles',CA:'America/Los_Angeles',MX:'America/Mexico_City',GB:'Europe/London',BE:'Europe/Brussels',IN:'Asia/Kolkata'};
export function localMidnight(date:string,timeZone:string){
 const midnight=Date.parse(`${date}T00:00:00Z`);let instant=midnight;let offset='Z';
 for(let i=0;i<3;i++){const zone=new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName:'longOffset'}).formatToParts(new Date(instant)).find(p=>p.type==='timeZoneName')!.value;offset=zone==='GMT'?'Z':zone.replace('GMT','');instant=Date.parse(`${date}T00:00:00${offset}`);}
 return `${date}T00:00:00${offset}`;
}
const cache=new Map<string,{expires:number;value:OrderMetrics}>();
export async function getOrderMetrics(m:Market,start:string,end:string){
 const key=`${m.code}:${start}:${end}`;const cached=cache.get(key);if(cached&&cached.expires>Date.now())return cached.value;
 const timeZone=zones[m.code];const next=new Date(Date.parse(`${end}T00:00:00Z`)+86400000).toISOString().slice(0,10);
 const params=new URLSearchParams({marketplaceIds:m.id,interval:`${localMidnight(start,timeZone)}--${localMidnight(next,timeZone)}`,granularity:'Day',granularityTimeZone:timeZone});
 const raw=await amazon<{payload:{interval:string;orderCount:number;orderItemCount:number;unitCount:number;totalSales:{amount:number;currencyCode:string}}[]}>(m.region,`/sales/v1/orderMetrics?${params}`);
 if(!Array.isArray(raw.payload)||!raw.payload.length)throw new AmazonError(502,'Amazon returned no order metrics for this period.');
 const days=raw.payload.map(d=>{if(![d.orderCount,d.orderItemCount,d.unitCount,d.totalSales?.amount].every(Number.isFinite)||d.totalSales.currencyCode!==m.currency)throw new AmazonError(502,'Amazon returned incomplete order metrics.');return {date:d.interval.slice(0,10),orders:d.orderCount,orderItems:d.orderItemCount,units:d.unitCount,sales:d.totalSales.amount};});
 const total=days.reduce((a,d)=>({orders:a.orders+d.orders,orderItems:a.orderItems+d.orderItems,units:a.units+d.units,sales:a.sales+d.sales}),{orders:0,orderItems:0,units:0,sales:0});
 const value={...total,currency:m.currency,timeZone,checkedAt:new Date().toISOString(),days};
 if(cache.size>=20)cache.delete(cache.keys().next().value!);cache.set(key,{value,expires:Date.now()+300000});return value;
}
