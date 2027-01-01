// A till that staff use, which then takes the cash for one order: node till.mjs <order id>
import fs from 'node:fs';
const base=process.env.BASE||'http://demo.localhost:3200',pw=process.env.PW;
const client=()=>{const jar={};return async(m,p,b,more={})=>{const h={...(b?{'Content-Type':'application/json'}:{}),...more,Cookie:Object.entries(jar).map(([k,v])=>`${k}=${v}`).join('; ')};
 const x=jar['__Host-XSRF-TOKEN']||jar['XSRF-TOKEN'];if(x)h['X-XSRF-TOKEN']=decodeURIComponent(x);
 const r=await fetch(base+'/api/v1'+p,{method:m,headers:h,body:b&&JSON.stringify(b)});for(const c of r.headers.getSetCookie()){const[k,v]=c.split(';')[0].split(/=(.*)/s);jar[k]=v}
 const t=await r.text();let j;try{j=t&&JSON.parse(t)}catch{j=t}return {s:r.status,j,tag:r.headers.get('etag')}}};
const say=(w,r,x='')=>console.log(r.s<300?'ok':'!!',w,r.s,r.s<300?x:`${r.j?.code} ${JSON.stringify(r.j?.errors??r.j?.detail??r.j).slice(0,400)}`);
const ts={'X-Turnstile-Token':'XXXX.DUMMY.TOKEN.XXXX'},idem=()=>({'Idempotency-Key':crypto.randomUUID()});
const go=client();await go('GET','/auth/csrf');
const A={Authorization:'Bearer '+(await go('POST','/auth/login',{email:'owner@demo.example',password:pw},ts)).j.accessToken};
const id=(await go('GET','/locations')).j.content[0].id,L=`/admin/locations/${id}`;
for(const d of (await go('GET',L+'/devices?size=50',undefined,A)).j.content??[])if(/^Till \d+$/.test(d.name))await go('DELETE',`${L}/devices/${d.id}`,undefined,A);
const c=await go('POST',L+'/device-pairing-codes',{name:'Till '+Date.now()%1000,kind:'TILL'},A),p=await go('POST','/auth/device/pairing',{code:c.j.code},ts);console.log('pair',c.s,p.s,c.j.code&&'',p.j.code??'');
 await go('PUT','/me/pin',{pin:'4826'},A);const T={Authorization:'Bearer '+(await go('POST','/auth/device',{credential:p.j.credential})).j.accessToken};const s=await go('POST','/device/pin-sign-in',{pin:'4826'},T);console.log('pin',s.s,Object.keys(s.j));
 const P={Authorization:'Bearer '+s.j.accessToken},menu=(await go('GET',`/locations/${id}/menu`)).j,item=menu.categories.flatMap(c=>c.items).find(i=>!i.modifierGroups?.length);
 const o=await go('POST',`/locations/${id}/staff-orders`,{fulfillment:'PICKUP',lines:[{itemId:item.id,quantity:1}]},{...P,'Idempotency-Key':crypto.randomUUID()});console.log('till order',o.s,o.j.orderNumber??o.j.code);

const order=process.argv[2];
if(order){const cash=()=>go('POST',`/orders/${order}/cash-payments`,{given:'50.00'},{...P,...idem()});let r=await cash();
 if(r.s>=300){console.log('cash',r.s,r.j.code,r.j.detail);const w=await go('POST',`/locations/${id}/drawer-sessions`,{openingFloat:'100.00'},P);console.log('drawer',w.s,w.j.code??'',JSON.stringify(w.j.errors??'').slice(0,200));r=await cash()}
 console.log('cash at the till',r.s,r.j.code??'',r.j.detail??'')}
