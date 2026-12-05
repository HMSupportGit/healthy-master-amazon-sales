import {getChatGPTUser} from '../../chatgpt-auth';
import {dates,marketFor,AmazonError} from '../../../lib/amazon';
import {stockHistory} from '../../../lib/stock-history';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in to view stock history.'},{status:401});
 try{const p=new URL(request.url).searchParams;const platform=p.get('platform');if(!['amazon','walmart'].includes(platform??''))return Response.json({error:'Choose a supported platform.'},{status:400});const market=platform==='walmart'?'US':marketFor(p.get('market')).code;const {start,end}=dates(p.get('start'),p.get('end'));return Response.json(await stockHistory(`${platform}:${market}`,start,end),{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e instanceof AmazonError?e.message:'Stock history could not be loaded. Restart the server if the database was just enabled.'},{status:e instanceof AmazonError?e.status:503});}
}
