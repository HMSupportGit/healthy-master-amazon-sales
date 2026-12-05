import {recordStock} from '../../../lib/stock-history';
import {getChatGPTUser} from '../../chatgpt-auth';
import {AmazonError,marketFor} from '../../../lib/amazon';
import {inventory} from '../../../lib/inventory';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in to view inventory.'},{status:401});
 try{const u=new URL(request.url);const data=await inventory(marketFor(u.searchParams.get('market')),u.searchParams.get('refresh')==='1');let historySaved=true;try{await recordStock('amazon:'+data.market,data.checkedAt,data.items.map(i=>({key:JSON.stringify([i.sku,i.fnsku,i.condition]),sku:i.sku,name:i.name,source:'FBA / '+i.condition,available:i.available,onHand:i.onHand})));}catch{historySaved=false;}return Response.json({...data,historySaved},{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e instanceof AmazonError&&e.status===403?'Inventory access denied. Enable an approved Product Listing or Amazon Fulfillment role and reauthorize this seller account.':e instanceof AmazonError?e.message:'Inventory could not be loaded. Retry shortly.'},{status:e instanceof AmazonError?e.status:502});}
}
