const origin='http://127.0.0.1:5173';
const sign=await fetch(`${origin}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});
const cookie=sign.headers.get('set-cookie')?.split(';')[0];
if(!cookie)throw new Error('Local sign-in failed.');
for(const market of ['US','GB']){
 const response=await fetch(`${origin}/api/reports?market=${market}`,{headers:{cookie}});
 const data=await response.json();
 console.log(JSON.stringify({market,status:response.status,reports:data.reports?.map(r=>({id:r.reportId,status:r.processingStatus,start:r.dataStartTime,end:r.dataEndTime})),error:data.error}));
}
const end=new Date();end.setUTCDate(end.getUTCDate()-2);const start=new Date(end);start.setUTCDate(start.getUTCDate()-29);
if(process.argv.includes('--sync')){
 const response=await fetch(`${origin}/api/reports`,{method:'POST',headers:{cookie,origin,'Content-Type':'application/json'},body:JSON.stringify({market:'US',start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)})});
 const data=await response.json();console.log(JSON.stringify({action:'request-sales-report',status:response.status,...data}));
}
if(process.argv.includes('--report')){
 const id=process.argv[process.argv.indexOf('--report')+1];const response=await fetch(`${origin}/api/reports?market=US&id=${encodeURIComponent(id)}`,{headers:{cookie}});
 const r=await response.json();console.log(JSON.stringify({action:'load-report',status:response.status,processing:r.report?.processingStatus,days:r.data?.days?.length,products:r.data?.products?.length,currency:r.data?.currency,error:r.error}));
}
