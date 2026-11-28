/* Donyi Thrift Fashion server: serves the site, creates orders, takes Razorpay payments, stores orders in orders.json */
const express=require('express'),crypto=require('crypto'),fs=require('fs');
try{fs.readFileSync('.env','utf8').split('\n').forEach(l=>{const m=l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2]})}catch(e){}
const{RAZORPAY_KEY_ID:KEY,RAZORPAY_KEY_SECRET:SECRET,ADMIN_KEY='change-me',PORT=3000}=process.env;
const DB='orders.json',PDB='products.json';
const loadP=()=>{try{return JSON.parse(fs.readFileSync(PDB))}catch(e){const s=require('./public/js/products.js').map(p=>({...p,stock:3}));fs.writeFileSync(PDB,JSON.stringify(s,null,2));return s}};
const saveP=p=>fs.writeFileSync(PDB,JSON.stringify(p,null,2));
const load=()=>{try{return JSON.parse(fs.readFileSync(DB))}catch(e){return[]}},save=o=>fs.writeFileSync(DB,JSON.stringify(o,null,2));
const app=express();app.use(express.json({limit:'6mb'}));app.use(express.static('public'));
const bad=(res,m,c=400)=>res.status(c).json({error:m});

function price(items,coupon){let sub=0,lines=[];const PRODUCTS=loadP();
  if(!Array.isArray(items)||!items.length||items.length>30)return null;
  for(const i of items){const p=PRODUCTS.find(p=>p.id===i.id);if(!p||!Number.isInteger(i.q)||i.q<1||i.q>20||i.q>p.stock)return null;sub+=p.price*i.q;lines.push({id:p.id,n:p.name,q:i.q,p:p.price})}
  const disc=coupon==='WELCOME10'?Math.round(sub*.1):0,ship=sub-disc>=999?0:49;return{lines,sub,disc,ship,total:sub-disc+ship}}

app.post('/api/order',async(req,res)=>{const{items,customer:c={},coupon,method}=req.body||{},t=price(items,coupon);
  if(!t)return bad(res,'Invalid cart, or an item just sold out.');
  if(!c.name||c.name.length<2||!/^\d{10}$/.test(c.phone)||!c.address||c.address.length<8)return bad(res,'Invalid customer details.');
  if(method!=='online'&&method!=='cod')return bad(res,'Invalid payment method.');
  const o={id:'DTF'+crypto.randomBytes(5).toString('hex').toUpperCase(),date:new Date().toLocaleString('en-IN'),customer:{name:c.name.slice(0,60),phone:c.phone,address:c.address.slice(0,300)},
    items:t.lines,total:t.total,method,status:method==='cod'?'Cash on delivery':'Awaiting payment'};
  if(method==='online'){
    if(!KEY||!SECRET)return bad(res,'Online payment is not set up yet (missing Razorpay keys).',503);
    try{const r=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Basic '+Buffer.from(KEY+':'+SECRET).toString('base64')},
      body:JSON.stringify({amount:t.total*100,currency:'INR',receipt:o.id})});const j=await r.json();if(!r.ok)throw new Error('gateway');o.rzp=j.id}
    catch(e){return bad(res,'Payment gateway error. Please try again.',502)}}
  const ps=loadP();o.items.forEach(i=>ps.find(p=>p.id===i.id).stock-=i.q);saveP(ps);   // one-of-a-kind stock is reserved
  const all=load();all.unshift(o);save(all);
  res.json({id:o.id,total:o.total,key:KEY,rzp:o.rzp,amount:t.total*100})});

app.post('/api/verify',(req,res)=>{const{id,razorpay_order_id:ro,razorpay_payment_id:rp,razorpay_signature:rs}=req.body||{},all=load(),o=all.find(o=>o.id===id);
  if(!o||o.rzp!==ro||!rp||!rs)return bad(res,'Order not found.');
  const sig=crypto.createHmac('sha256',SECRET).update(ro+'|'+rp).digest('hex');
  if(sig.length!==rs.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(rs)))return bad(res,'Payment verification failed.');
  o.status='Paid';o.payId=rp;save(all);res.json({ok:true})});

app.get('/api/orders',(req,res)=>{const ids=String(req.query.ids||'').split(',').slice(0,50);
  res.json(load().filter(o=>ids.includes(o.id)).map(({id,date,items,total,status})=>({id,date,items,total,status})))});

const admin=(req,res,next)=>req.headers['x-admin-key']===ADMIN_KEY&&ADMIN_KEY!=='change-me'?next():bad(res,'Unauthorized',401);
app.get('/api/admin/orders',admin,(req,res)=>res.json(load()));
app.post('/api/admin/status',admin,(req,res)=>{const all=load(),o=all.find(o=>o.id===req.body.id);if(!o)return bad(res,'Not found',404);if(req.body.status==='Cancelled'&&o.status!=='Cancelled'){const ps=loadP();o.items.forEach(i=>{const p=ps.find(p=>p.id===i.id);if(p)p.stock+=i.q});saveP(ps)}
  o.status=String(req.body.status).slice(0,30);save(all);res.json({ok:true})});

app.get('/api/products',(req,res)=>res.json(loadP()));
app.post('/api/admin/products',admin,(req,res)=>{const b=req.body||{},ps=loadP(),price=Math.round(+b.price),stock=Math.round(+b.stock);
  if(!b.name||!b.cat||!(price>0)||!(stock>=0))return bad(res,'Please fill name, category, price and stock.');
  let p=b.id&&ps.find(p=>p.id===+b.id);if(!p){p={id:Math.max(0,...ps.map(p=>p.id))+1,emoji:'👗'};ps.push(p)}
  Object.assign(p,{name:String(b.name).slice(0,80),cat:String(b.cat).slice(0,30),price,stock,cond:String(b.cond||'Good').slice(0,20),desc:String(b.desc||'').slice(0,160)});
  const m=/^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(b.image||'');
  if(m){const buf=Buffer.from(m[2],'base64');if(buf.length>3e6)return bad(res,'Image too large.');fs.mkdirSync('public/uploads',{recursive:true});
    const f='uploads/'+crypto.randomBytes(6).toString('hex')+'.'+(m[1]==='jpeg'?'jpg':m[1]);fs.writeFileSync('public/'+f,buf);p.img='/'+f}
  saveP(ps);res.json(p)});
app.post('/api/admin/products/delete',admin,(req,res)=>{saveP(loadP().filter(p=>p.id!==+req.body.id));res.json({ok:true})});

app.listen(PORT,()=>console.log(`Donyi Thrift Fashion running → http://localhost:${PORT}  (admin: /admin.html)`));
