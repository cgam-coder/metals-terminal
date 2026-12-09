import fs from 'node:fs';
import {createPublicKey,publicEncrypt,constants,createHash} from 'node:crypto';
import {chromium} from 'playwright';
const request=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(!/^[a-zA-Z0-9-]{12,64}$/.test(request.id)||!['1mo','3mo','6mo','1y','2y','5y','10y','3d','5d','2w'].includes(request.period)||!(/^[A-Za-z0-9_-]{342}$/.test(request.n))||request.e!=='AQAB')throw Error('Invalid read request');
const publicKey=createPublicKey({key:{kty:'RSA',n:request.n,e:request.e},format:'jwk'});
if(publicKey.asymmetricKeyDetails.modulusLength!==2048)throw Error('Invalid key size');
const url='https://cgam-coder.github.io/metals-terminal/?period='+request.period+'&chat_read='+request.id;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
let pageErrors=0;
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('pageerror',()=>pageErrors++);
 const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 if(!res?.ok())throw Error('Public terminal HTTP failure');
 const publicHTML=await res.body(),localHTML=fs.readFileSync('index.html');
 const sha=b=>createHash('sha256').update(b).digest('hex');
 if(sha(publicHTML)!==sha(localHTML))throw Error('Public HTML differs from checkout main; publication not verified');
 // Verify all four public controllers and theme independently. No interception of provider responses.
 for(const path of ['quality.js','indices.js','fundamentals.js','explanations.js','theme.css']){
  const r=await page.request.get(new URL(path,url).href+'?chat_verify='+request.id,{timeout:15000});
  if(!r.ok()||sha(await r.body())!==sha(fs.readFileSync(path)))throw Error('Public controller differs from checkout: '+path);
 }
 let settled=true;
 try{await page.waitForFunction(()=>['futures','macro','v4','v5','xaus','vix','indices'].every(k=>window.metalsQualityDone?.has(k)),null,{timeout:95000})}catch{settled=false}
 await page.waitForTimeout(300);
 const data=await page.evaluate(()=>{
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
  const val=(id)=>clean(document.getElementById(id)?.textContent);
  const iso=t=>Number.isFinite(t)?new Date(t*1000).toISOString():null;
  const round=x=>Number.isFinite(x)?Number(x.toPrecision(10)):null;
  const describe=(rows,fn,dt)=>{
    const valid=(rows||[]).map(r=>[dt(r),fn(r)]).filter(r=>r[0]&&Number.isFinite(r[1]));
    if(!valid.length)return null;
    const a=valid[0],b=valid.at(-1),v=valid.map(r=>r[1]);
    return {n:v.length,from:a[0],start:round(a[1]),to:b[0],last:round(b[1]),delta:round(b[1]-a[1]),min:round(Math.min(...v)),max:round(Math.max(...v)),tail:valid.slice(-4).map(([d,x])=>[d,round(x)]),...(valid.length<=32?{points:valid.map(([d,x])=>[d,round(x)])}:{})};
  };
  const futures=Object.fromEntries(FUTURE_KEYS.map(k=>{
    const all=futuresCache[k]||[],rows=pickPeriodRows(all,nativePeriod,'futures'),q=futuresQuotes[k];
    const display=document.getElementById('q-'+k);
    return [k,{symbol:FUTURES_PUBLIC[k].code,provider:futuresProviders[k],state:futuresSymbolState[k],history:describe(rows,r=>r.c,r=>r.date),quote:q||null,shown:clean(display?.querySelector('.metal-main-price')?.textContent),lastClosed:all.at(-1)?.date||null}];
  }));
  const xa=Object.fromEntries(['gold','silver','dxy','eur'].map(k=>[k,{asOf:nativeData[k]?.asOf||null,state:nativeData[k]?.state||null,series:describe(nativeData[k]?.points,r=>r.c,r=>iso(r.t))}]));
  const macroSeries=Object.fromEntries(MACRO_SERIES.map(k=>{
    const all=macro?.series?.[k]||[],last=all.at(-1),cut=last?windowStart(last.date,activePeriodLabel()):null;
    const rows=cut?all.filter(r=>r.date>=cut):[];
    return [k,{source:macroSourceLabel([k]),live:macroOfficialKeys.has(k),series:describe(rows,r=>r.value,r=>r.date),latest:last||null}];
  }));
  const nom=getRows().filter(r=>Number.isFinite(r.DGS2)&&Number.isFinite(r.DGS10)),real=getRows().filter(r=>Number.isFinite(r.DGS10)&&Number.isFinite(r.DFII10));
  const charts={};
  for(const [id,p] of marketChartCache){
   if(id.startsWith('detail-')||!Array.isArray(p.dates)||!Array.isArray(p.lines))continue;
   charts[id]={unit:p.unit,series:p.lines.map(s=>({label:s.label,...describe(p.dates.map((t,i)=>({t,v:s.points[i]})),r=>r.v,r=>iso(r.t))}))};
  }
  const cot=Object.fromEntries(['gold','silver'].map(k=>{
    const all=v4State.cot?.[k]||[],last=all.at(-1),p=v4RollingPercentiles(all);
    return [k,{last:last||null,percentile52:last?p.get(last.date)??null:null,net:describe(v4Slice(all),r=>r.net,r=>r.date),oi:describe(v4Slice(all),r=>r.oi,r=>r.date)}];
  }));
  const vix=describe(pickPeriodRows((cboeHistory||[]).map(r=>({date:r.date,t:Date.parse(r.date+'T12:00:00Z')/1000,c:r.value??r.c})),nativePeriod,'vix'),r=>r.c,r=>r.date);
  const stateText=Object.fromEntries([...document.querySelectorAll('.v4-card[id]')].map(e=>[e.id,{state:val(e.id+'-state'),dates:val(e.id+'-dates')}]));
  const quality=[...document.querySelectorAll('#source-audit-content .source-audit-row')].map(e=>({label:clean(e.querySelector('.source-audit-name')?.textContent),mode:clean(e.querySelector('.source-audit-method')?.textContent),dates:clean(e.querySelector('.source-audit-date')?.textContent),state:clean(e.querySelector('.source-audit-state')?.textContent),note:e.title}));
  return {version:val('version'),period:nativePeriod,completed:[...window.metalsQualityDone],futuresState:futuresCheckState,futures,spotAndFx:xa,vix,macro:macroSeries,spread10_2:describe(macroWindowRows(nom,'curve'),r=>r.DGS10-r.DGS2,r=>r.date),breakeven:describe(macroWindowRows(real,'reals'),r=>r.DGS10-r.DFII10,r=>r.date),cot,etf:v4State.flows||null,charts,stateText,quality,complement:window.metalsV5Audit,indices:window.metalsIndicesAudit};
 });
 if(data.period!==request.period||!Array.isArray(data.quality)||data.quality.length!==20)throw Error('Unexpected public schema or incomplete source audit');
 const envelope={schema:1,id:request.id,capturedAt:new Date().toISOString(),commit:process.env.GITHUB_SHA,publicHtmlSha256:sha(publicHTML),settled,pageErrors,data};
 // Log only authenticated OAEP ciphertext, never plaintext quotes, screenshots or raw provider responses.
 const raw=Buffer.from(JSON.stringify(envelope),'utf8');
 if(raw.length>180000)throw Error('Report exceeds bounded size');
 const chunks=[];
 // RSA-2048 OAEP SHA-256 supports up to 190 bytes. Each block carries position and
 // total so that omission, duplication and reordering are detected by the client.
 const size=178,count=Math.ceil(raw.length/size);
 for(let i=0;i<count;i++){
  const header=Buffer.alloc(8);header.writeUInt32BE(i);header.writeUInt32BE(count,4);
  const block=Buffer.concat([header,raw.subarray(i*size,(i+1)*size)]);
  chunks.push(publicEncrypt({key:publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256',oaepLabel:Buffer.from(request.id)},block).toString('base64'));
 }
 console.log('METALS_CHAT_BEGIN '+request.id+' '+chunks.length);
 for(let i=0;i<chunks.length;i++)console.log('METALS_CHAT_BLOCK '+request.id+' '+i+' '+chunks[i]);
 console.log('METALS_CHAT_END '+request.id+' '+chunks.length+' groups='+data.quality.length+' settled='+settled+' pageErrors='+pageErrors);
}finally{await browser.close()}
