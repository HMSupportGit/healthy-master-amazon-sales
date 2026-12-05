import {amazon,AmazonError} from './amazon';
import type {Market} from './markets';
export type InventoryItem={sku:string;asin:string;fnsku:string;name:string;condition:string;available:number;reserved:number;unsellable:number;researching:number;inboundWorking:number;inboundShipped:number;inboundReceiving:number;onHand:number;total:number;updated:string};
export type InventorySnapshot={market:string;checkedAt:string;items:InventoryItem[];scope:string};
const cache=new Map<string,{expires:number;data:InventorySnapshot}>();
export async function inventory(m:Market,fresh=false){
 const saved=cache.get(m.code);if(!fresh&&saved&&saved.expires>Date.now())return saved.data;
 const items:InventoryItem[]=[];const seen=new Set<string>();let token:string|undefined;
 do{
  const p=new URLSearchParams({granularityType:'Marketplace',granularityId:m.id,marketplaceIds:m.id,details:'true'});if(token)p.set('nextToken',token);
  const result=await amazon<{payload:{inventorySummaries:any[]};pagination?:{nextToken?:string}}>(m.region,`/fba/inventory/v1/summaries?${p}`);
  if(!Array.isArray(result.payload?.inventorySummaries))throw new AmazonError(502,'Amazon returned an incomplete inventory response.');
  for(const row of result.payload.inventorySummaries){
   const d=row.inventoryDetails;if(!d)throw new AmazonError(502,'Detailed inventory quantities were not returned.');
   const quantity=(v:unknown)=>{if(v==null)return 0;if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw new AmazonError(502,'Amazon returned an invalid inventory quantity.');return v;};
   const available=quantity(d.fulfillableQuantity),reserved=quantity(d.reservedQuantity?.totalReservedQuantity),unsellable=quantity(d.unfulfillableQuantity?.totalUnfulfillableQuantity),researching=quantity(d.researchingQuantity?.totalResearchingQuantity);
   items.push({sku:row.sellerSku??'',asin:row.asin??'',fnsku:row.fnSku??'',name:row.productName??row.sellerSku??row.asin,condition:row.condition??'',available,reserved,unsellable,researching,inboundWorking:quantity(d.inboundWorkingQuantity),inboundShipped:quantity(d.inboundShippedQuantity),inboundReceiving:quantity(d.inboundReceivingQuantity),onHand:available+reserved+unsellable,total:quantity(row.totalQuantity),updated:row.lastUpdatedTime??''});
  }
  token=result.pagination?.nextToken;if(token){if(seen.has(token)||seen.size>=100)throw new AmazonError(502,'Inventory pagination did not finish. No partial totals have been shown.');seen.add(token);}
 }while(token);
 const data={market:m.code,checkedAt:new Date().toISOString(),items,scope:'FBA only; merchant warehouse and AWD stock excluded'};cache.set(m.code,{expires:Date.now()+60000,data});return data;
}
