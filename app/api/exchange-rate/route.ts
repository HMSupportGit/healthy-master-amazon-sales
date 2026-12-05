import {getChatGPTUser} from '../../chatgpt-auth';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 if(!await getChatGPTUser())return Response.json({error:'Sign in required.'},{status:401});
 const base=new URL(request.url).searchParams.get('base');
 if(!['USD','GBP','CAD','MXN','EUR'].includes(base??''))return Response.json({error:'Unsupported currency.'},{status:400});
 try{const response=await fetch(`https://api.frankfurter.dev/v2/rate/${base}/INR`,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error();const rate=await response.json() as {date:string;base:string;quote:string;rate:number};if(rate.base!==base||rate.quote!=='INR'||!Number.isFinite(rate.rate)||rate.rate<=0)throw new Error();return Response.json({...rate,source:'Frankfurter',fetchedAt:new Date().toISOString(),kind:'reference'},{headers:{'Cache-Control':'private, max-age=300'}});}catch{return Response.json({error:'Exchange rate unavailable. Values remain in the original currency.'},{status:502});}
}
