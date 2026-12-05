import {getChatGPTUser} from '../../chatgpt-auth';
import {dates,marketFor,AmazonError} from '../../../lib/amazon';
import {stockHistory} from '../../../lib/stock-history';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in to view stock history.'},{status:401});
 try{const p=new URL(request.url).searchParams;const platform=p.get('platform');if(!['amazon','walmart'].includes(platform??''))return Response.json({error:'Choose a supported platform.'},{status:400});const market=platform==='walmart'?'US':marketFor(p.get('market')).code;const {start,end}=dates(p.get('start'),p.get('end'));return Response.json(await stockHistory(`${platform}:${market}`,start,end),{headers:{'Cache-Control':'no-store'}});}catch(e){
  if(e instanceof AmazonError)return Response.json({error:e.message},{status:e.status});
  const detail=e instanceof Error?e.message:'';
  const code=(e as {code?:string})?.code;
  const reason=code||detail;
  const message=detail.includes('MySQL is not configured')?detail:reason?`Stock history could not be loaded (${reason}).`:'Stock history could not be loaded. Check your MySQL connection settings.';
  return Response.json({error:message},{status:503});
 }
}
