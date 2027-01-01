// Stands in for Google's address lookup, on this machine only. "Far" streets are 40 km away, "Nowhere" isn't found.
import http from 'node:http';
http.createServer((q,s)=>{const a=new URL(q.url,'http://x').searchParams.get('address')??'';s.setHeader('content-type','application/json');
 console.log(a);const at=/far/i.test(a)?{lat:40.16,lng:-89.64}:/nowhere/i.test(a)?null:/100 main/i.test(a)?{lat:39.8,lng:-89.64}:{lat:39.807,lng:-89.645};
 s.end(JSON.stringify(at?{status:'OK',results:[{geometry:{location:at}}]}:{status:'ZERO_RESULTS',results:[]}))}).listen(8099,'127.0.0.1');
