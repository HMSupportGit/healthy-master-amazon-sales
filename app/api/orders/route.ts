import {getChatGPTUser} from '../../chatgpt-auth';
import {AmazonError,dates,marketFor} from '../../../lib/amazon';
import {getOrderMetrics} from '../../../lib/order-metrics';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in to view orders.'},{status:401});
 try{const u=new URL(request.url);const m=marketFor(u.searchParams.get('market'));const {start,end}=dates(u.searchParams.get('start'),u.searchParams.get('end'));return Response.json(await getOrderMetrics(m,start,end),{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e instanceof AmazonError?e.message:'Orders are unavailable. Retry shortly.'},{status:e instanceof AmazonError?e.status:502});}
}
