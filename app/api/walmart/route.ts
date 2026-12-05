import {recordStock} from '../../../lib/stock-history';
import {getChatGPTUser} from '../../chatgpt-auth';
import {dates,AmazonError} from '../../../lib/amazon';
import {catalog,stock,orders,paymentStatement,WalmartError} from '../../../lib/walmart';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in to view Walmart data.'},{status:401});
 try{const u=new URL(request.url);const kind=u.searchParams.get('kind');let data;if(kind==='catalog')data=await catalog();else if(kind==='inventory'){data=await stock();let historySaved=true;try{await recordStock('walmart:US',data.checkedAt,data.items.map((i:any)=>({key:JSON.stringify([i.sku,i.source]),sku:i.sku,name:i.name,source:i.source,available:i.available,onHand:i.onHand})));}catch{historySaved=false;}data={...data,historySaved};}else if(kind==='statement')data=await paymentStatement();else if(kind==='orders'){const {start,end}=dates(u.searchParams.get('start'),u.searchParams.get('end'));data=await orders(start,end);}else return Response.json({error:'Choose orders, catalog or inventory.'},{status:400});return Response.json(data,{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e instanceof WalmartError||e instanceof AmazonError?e.message:'Walmart is unavailable. Please retry shortly.'},{status:e instanceof WalmartError||e instanceof AmazonError?e.status:502});}
}
