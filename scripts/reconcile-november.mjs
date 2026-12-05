import {writeFileSync,mkdirSync} from 'node:fs';
const base='http://127.0.0.1:5173';
const sign=await fetch(`${base}/signin-with-chatgpt?return_to=/`,{redirect:'manual'});const cookie=sign.headers.get('set-cookie')?.split(';')[0];
for(const market of ['US','GB']){
 const result=await fetch(`${base}/api/reports`,{method:'POST',headers:{cookie,origin:base,'Content-Type':'application/json'},body:JSON.stringify({market,start:'2026-11-01',end:'2026-11-30'})});
 const report=await result.json();console.log(JSON.stringify({market,status:result.status,...report}));if(!report.reportId)continue;
 const r=await fetch(`${base}/api/reports?market=${market}&id=${report.reportId}`,{headers:{cookie}});const body=await r.json();
 if(body.data){mkdirSync('outputs',{recursive:true});writeFileSync(`outputs/november-${market}.json`,JSON.stringify(body.data,null,2));console.log(JSON.stringify({market,totals:body.data.days.reduce((a,d)=>({sales:a.sales+d.sales,units:a.units+d.units,orderItems:a.orderItems+d.orderItems}),{sales:0,units:0,orderItems:0}),days:body.data.days}));}else console.log(JSON.stringify({market,processing:body.report?.processingStatus,error:body.error}));
}
