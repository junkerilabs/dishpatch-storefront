// A delivery area and fee, then deliveries of every kind on the real backend.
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
if(process.argv[2]==='setup'){
// The restaurant takes deliveries, paid at the door, within 5 km for $4.50.
const loc=await go('GET',L,undefined,A),s=loc.j.settings,keep={};
for(const f of (process.env.FIELDS||'').split(','))if(f&&loc.j[f]!==undefined)keep[f]=loc.j[f];
say('location',await go('PUT',L,{...keep,acceptsDelivery:true,acceptsPickup:true,acceptingOrders:true,deliveryFee:'3.00',paymentMethods:{...s.paymentMethods,cashOnPickup:true,cashOnDelivery:true},tips:s.tips,socialLinks:s.socialLinks,sendOrderEmails:s.sendOrderEmails,scheduledOrders:s.scheduledOrders},{...A,'If-Match':loc.tag}));
for(const z of (await go('GET',L+'/delivery-zones',undefined,A)).j)await go('DELETE',`${L}/delivery-zones/${z.id}`,undefined,A);
process.exit()}
const menu=(await go('GET',`/locations/${id}/menu`)).j,item=menu.categories.flatMap(c=>c.items).find(i=>!i.modifierGroups?.length),lines=[{itemId:item.id,quantity:2}];
const to=(line1,line2)=>({address:{line1,line2,city:'Springfield',region:'IL',postalCode:'62701',countryCode:'US'},instructions:'Ring twice, side door'});
const web=(more,H={},c=go)=>c('POST',`/locations/${id}/orders`,{fulfillment:'DELIVERY',lines,paymentMethod:'CASH_ON_DELIVERY',...more},{...H,...ts,...idem()});
const guest={name:'Noor A.',email:'noor@example.test',phone:'+12175550123'},made=[];
const keepIt=(what,r)=>{say(what,r,r.j.orderNumber);if(r.s<300)made.push({what,id:r.j.id??r.j.orderId,n:r.j.orderNumber})};
say('check inside',await go('POST',`/locations/${id}/delivery-check`,{address:to('12 Oak Street','Apt 3').address}),'');
const far=await web({guest,delivery:to(''+(crypto.randomUUID().slice(0,3))+' Far Road')});console.log('outside the area:',far.s,far.j.code);
const lost=await web({guest,delivery:to(''+(crypto.randomUUID().slice(0,3))+' Nowhere Lane')});console.log('address not found:',lost.s,lost.j.code);
keepIt('delivery guest',await web({guest,delivery:to('12 Oak Street','Apt 3')}));
keepIt('delivery guest 2',await web({guest:{...guest,name:'Ben K.'},delivery:to('14 Oak Street')}));
keepIt('delivery guest 3',await web({guest:{...guest,name:'Uma S.'},delivery:to('18 Oak Street')}));
keepIt('delivery to cancel',await web({guest:{...guest,name:'Ola P.'},delivery:to('16 Oak Street')}));
// DoorDash and Grubhub, from the program that reads their orders, once the owner takes them.
say('takes DoorDash and Grubhub',await go('PUT',`/locations/${id}/email-order-sources`,{website:'LIVE',doordash:'LIVE',grubhub:'LIVE'},{...A,'If-Match':(await go('GET',`/locations/${id}/email-order-sources`,undefined,A)).tag}));
for(const d of (await go('GET',L+'/devices?size=50',undefined,A)).j.content??[])if(d.kind==='ORDER_READER')await go('DELETE',`${L}/devices/${d.id}`,undefined,A);
const code=await go('POST',L+'/device-pairing-codes',{name:'Order reader',kind:'ORDER_READER'},A),pair=await go('POST','/auth/device/pairing',{code:code.j.code},ts);
const D={Authorization:'Bearer '+(await go('POST','/auth/device',{credential:pair.j.credential})).j.accessToken};
const ext=(ch,n,more)=>go('PUT',`/locations/${id}/external-orders/${ch}/${ch}-${n}-${Date.now()}`,{revision:Date.now(),number:n,placedAt:new Date().toISOString(),paid:true,fulfillment:'PICKUP',lines:[{name:item.name,quantity:2,unitPrice:'12.50'},{name:'Momo platter (theirs)',quantity:1,unitPrice:'18.00',note:'No onion'}],total:'46.55',tax:'3.55',...more},D);
keepIt('DoorDash',await ext('DOORDASH','77A1',{guestName:'Sam R.',guestPhone:'+12175550188',guestAddress:'9 Elm St, Apt 2, Springfield, IL 62701'}));
keepIt('Grubhub',await ext('GRUBHUB','5521',{guestName:'Ivy L.',specialInstructions:'Extra napkins'}));
const refused=await ext('DOORDASH','77A2',{fulfillment:'DELIVERY'});console.log('DoorDash sent as our own delivery:',refused.s,refused.j.code);
for(const m of made)if(!m.n)m.n=(await go('GET','/orders/'+m.id,undefined,A)).j.orderNumber;
console.log(made.map(m=>m.what+' '+m.n).join('\n'));
fs.writeFileSync('/tmp/deliveries.json',JSON.stringify(made),{mode:0o600});
const d=(await go('GET','/orders/'+made[0].id,undefined,A)).j;console.log(JSON.stringify({s:d.status,f:d.fulfillment,totals:d.totals,a:d.deliveryAddress,i:d.deliveryInstructions,p:d.payment}).slice(0,900));
const x=made.find(m=>m.what==='DoorDash');if(x){const e=(await go('GET','/orders/'+x.id,undefined,A)).j;console.log(JSON.stringify({s:e.status,g:e.guest,ga:e.guestAddress,keys:Object.keys(e)}).slice(0,900))}
