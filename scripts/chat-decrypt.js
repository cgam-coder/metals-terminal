/* Local-only OAEP reader. No network or private key persistence.
   Accepts ephemeral RSA JWK n,d and exact logs; public key encryption uses Node crypto. */
function decryptMetalsChat(logs,id,key){
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 function b64(s){s=s.replace(/-/g,"+").replace(/_/g,"/").replace(/=+$/,"");let v=0,b=0,a=[];for(const c of s){const i=alphabet.indexOf(c);if(i<0)throw Error("base64");v=(v<<6)|i;b+=6;if(b>=8){b-=8;a.push((v>>>b)&255)}}return a;}
 const ascii=s=>Array.from(s,c=>c.charCodeAt(0));
 const num=a=>a.reduce((x,v)=>(x<<8n)|BigInt(v),0n);
 const bytes=(x,len)=>{const a=Array(len).fill(0);for(let i=len-1;i>=0;i--){a[i]=Number(x&255n);x>>=8n}if(x)throw Error("RSA length");return a};
 function pow(a,e,m){let r=1n;while(e){if(e&1n)r=r*a%m;a=a*a%m;e>>=1n}return r}
 const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const rotr=(x,n)=>(x>>>n)|(x<<(32-n)),u32=(a,i)=>((a[i]<<24)|(a[i+1]<<16)|(a[i+2]<<8)|a[i+3])>>>0;
 const four=x=>[x>>>24,(x>>>16)&255,(x>>>8)&255,x&255];
 function hash(a){const len=a.length*8;a=[...a,128];while(a.length%64!==56)a.push(0);a.push(0,0,0,0,...four(len));let H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];for(let j=0;j<a.length;j+=64){const w=[];for(let i=0;i<16;i++)w.push(u32(a,j+i*4));for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rotr(x,7)^rotr(x,18)^(x>>>3))+w[i-7]+(rotr(y,17)^rotr(y,19)^(y>>>10)))>>>0}let [A,B,C,D,E,F,G,I]=H;for(let i=0;i<64;i++){const t1=(I+(rotr(E,6)^rotr(E,11)^rotr(E,25))+((E&F)^(~E&G))+K[i]+w[i])>>>0,t2=((rotr(A,2)^rotr(A,13)^rotr(A,22))+((A&B)^(A&C)^(B&C)))>>>0;I=G;G=F;F=E;E=(D+t1)>>>0;D=C;C=B;B=A;A=(t1+t2)>>>0}H=H.map((v,i)=>(v+[A,B,C,D,E,F,G,I][i])>>>0)}return H.flatMap(four)}
 function mgf(a,len){let out=[];for(let i=0;out.length<len;i++)out.push(...hash([...a,...four(i)]));return out.slice(0,len)}
 const xor=(a,b)=>a.map((v,i)=>v^b[i]);
 const n=num(b64(key.n)),d=num(b64(key.d)),labelHash=hash(ascii(id)),parts=new Map();let total=null;
 for(const line of logs.split("\n")){
  const marker="METALS_CHAT_BLOCK "+id+" ",i=line.indexOf(marker);if(i<0)continue;
  const fields=line.slice(i+marker.length).trim().split(/\s+/);if(fields.length!==2||!/^\d+$/.test(fields[0])||!/^[A-Za-z0-9+/]{342}==$/.test(fields[1]))continue;
  const c=b64(fields[1]);if(c.length!==256||num(c)>=n)throw Error("RSA ciphertext");
  const em=bytes(pow(num(c),d,n),256);if(em[0]!==0)throw Error("OAEP");
  const md=em.slice(33),seed=xor(em.slice(1,33),mgf(md,32)),db=xor(md,mgf(seed,223));
  if(labelHash.some((v,i)=>db[i]!==v))throw Error("OAEP label");
  let j=32;while(db[j]===0)j++;if(db[j++]!==1)throw Error("OAEP padding");
  const m=db.slice(j);if(m.length<8)throw Error("short block");
  const pos=u32(m,0),cnt=u32(m,4);if(pos!==Number(fields[0])||pos>=cnt||cnt<1||cnt>1100||parts.has(pos)||(total!==null&&total!==cnt))throw Error("block order");
  total=cnt;parts.set(pos,m.slice(8));
 }
 if(total===null||parts.size!==total)throw Error("Incomplete report "+parts.size+"/"+total);
 const a=[];for(let i=0;i<total;i++){if(!parts.has(i))throw Error("missing block");a.push(...parts.get(i))}
 const r=JSON.parse(decodeURIComponent(a.map(x=>"%"+x.toString(16).padStart(2,"0")).join("")));
 if(r.id!==id||r.schema!==1)throw Error("wrong report");return r;
}
