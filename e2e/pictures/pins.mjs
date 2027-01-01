// A till on the real backend: "lock" pairs it and enters wrong PINs until it locks, "try" enters the right one.
import fs from 'node:fs';
const base=process.env.BASE||'http://demo.localhost:3200',pw=process.env.PW,mode=process.argv[2];
const jar={};const go=async(m,p,b,more={})=>{const h={...(b?{'Content-Type':'application/json'}:{}),...more,Cookie:Object.entries(jar).map(([k,v])=>`${k}=${v}`).join('; ')};
 const x=jar['__Host-XSRF-TOKEN']||jar['XSRF-TOKEN'];if(x)h['X-XSRF-TOKEN']=decodeURIComponent(x);
 const r=await fetch(`${base}/api/v1${p}`,{method:m,headers:h,body:b&&JSON.stringify(b)});for(const c of r.headers.getSetCookie()){const[k,v]=c.split(';')[0].split(/=(.*)/s);jar[k]=v}
 const t=await r.text();let j;try{j=t&&JSON.parse(t)}catch{j=t}return {status:r.status,j}};
await go('GET','/auth/csrf');const ts={'X-Turnstile-Token':'XXXX.DUMMY.TOKEN.XXXX'};
const A={Authorization:`Bearer ${(await go('POST','/auth/login',{email:'owner@demo.example',password:pw},ts)).j.accessToken}`};
const id=(await go('GET','/locations')).j.content[0].id,f='/tmp/till-cred';
if(mode==='lock'){console.log('pin set',(await go('PUT','/me/pin',{pin:'4826'},A)).status);
 const c=await go('POST',`/admin/locations/${id}/device-pairing-codes`,{name:'Front counter',kind:'TILL'},A);const p=await go('POST','/auth/device/pairing',{code:c.j.code});if(!p.j.credential)console.log(c,p.status,p.j);fs.writeFileSync(f,p.j.credential,{mode:0o600})}
const T={Authorization:`Bearer ${(await go('POST','/auth/device',{credential:fs.readFileSync(f,'utf8')})).j.accessToken}`};
const pin=async v=>{const r=await go('POST','/device/pin-sign-in',{pin:v},T);return `${r.status} ${r.j.code??'signed in'}`};
if(mode==='lock')for(let i=0;i<5;i++)console.log('wrong',await pin('1357'));
console.log('right',await pin('4826'));
if(mode==='unlock'){const d=(await go('GET',`/admin/locations/${id}/devices?size=50`,undefined,A)).j.content.find(x=>x.pinLockedAt);console.log('locked at',d?.pinLockedAt,'unlock',(await go('DELETE',`/admin/locations/${id}/devices/${d?.id}/pin-lock`,undefined,A)).status);console.log('right',await pin('4826'))}
