/* Donyi Thrift Fashion shop logic. Orders and payments go through server.js. */
const $=s=>document.querySelector(s),K='donyi_thrift_v1';
let st={cart:{},wish:[],orders:[]};try{Object.assign(st,JSON.parse(localStorage.getItem(K)||'{}'))}catch(e){}
let PRODUCTS=[];
let cat='All',q='',coupon=false;
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const money=n=>'₹'+n.toLocaleString('en-IN');
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const P=id=>PRODUCTS.find(p=>p.id===id);
const toast=t=>{const e=$('#toast');e.textContent=t;e.className='on';setTimeout(()=>e.className='',1800)};

function render(){
  $('#chips').innerHTML=['All',...new Set(PRODUCTS.map(p=>p.cat)),'Saved'].map(c=>`<button class="chip ${c===cat?'on':''}" data-cat="${esc(c)}">${c==='Saved'?'❤ Saved':esc(c)}</button>`).join('');
  let l=PRODUCTS.filter(p=>(cat==='All'||(cat==='Saved'?st.wish.includes(p.id):p.cat===cat))&&p.name.toLowerCase().includes(q));
  const s=$('#sort').value;l.sort((a,b)=>s==='lo'?a.price-b.price:s==='hi'?b.price-a.price:b.id-a.id);
  $('#grid').innerHTML=l.map(p=>`<article class="pc"><button class="heart" data-wish="${p.id}">${st.wish.includes(p.id)?'❤':'🤍'}</button>
    <div class="pic">${p.img?`<img src="${esc(p.img)}" alt="">`:p.emoji}</div><h3>${esc(p.name)}</h3><span class="cond">${esc(p.cond)}</span><p>${esc(p.desc)}</p><div class="pr"><b>${money(p.price)}</b><span>${p.stock<1?'Sold out':p.stock<=3?'Only '+p.stock+' left':'In stock'}</span></div>
    ${p.stock>0?`<button class="btn" data-add="${p.id}">Add to cart</button>`:'<button class="btn" disabled>Sold out</button>'}</article>`).join('');
  $('#empty').hidden=l.length>0;renderCart();
}
function totals(){const sub=Object.entries(st.cart).reduce((a,[id,n])=>a+P(+id).price*n,0),disc=coupon?Math.round(sub*.1):0,ship=sub-disc>=999||!sub?0:49;
  return{sub,disc,ship,total:sub-disc+ship}}
function renderCart(){
  const e=Object.entries(st.cart);$('#cartN').textContent=e.reduce((a,[,n])=>a+n,0);
  $('#items').innerHTML=e.length?e.map(([id,n])=>{const p=P(+id);return `<div class="ci"><span class="em">${p.img?`<img src="${esc(p.img)}" alt="">`:p.emoji}</span><div style="flex:1"><b>${esc(p.name)}</b><br>${money(p.price)}</div>
    <div class="qty"><button data-q="${id}" data-d="-1">−</button>${n}<button data-q="${id}" data-d="1">+</button></div></div>`}).join(''):'<p class="note">Your cart is empty.</p>';
  const t=totals();$('#totals').innerHTML=`<div class="r"><span>Subtotal</span><span>${money(t.sub)}</span></div>${t.disc?`<div class="r"><span>Discount</span><span>−${money(t.disc)}</span></div>`:''}
   <div class="r"><span>Delivery</span><span>${t.ship?money(t.ship):'Free'}</span></div><div class="r tot"><span>Total</span><span>${money(t.total)}</span></div>`;
  $('#checkout').disabled=!e.length;
}
const modal=h=>{$('#mBody').innerHTML=h;$('#modal').classList.add('show')};

function checkoutForm(){modal(`<h2>Checkout</h2><input id="fN" placeholder="Full name"><input id="fP" placeholder="Phone (10 digits)" maxlength="10" inputmode="numeric">
  <textarea id="fA" placeholder="Delivery address (with pincode)"></textarea>
  <select id="fPay"><option value="online">Pay online (UPI / Card / Netbanking)</option><option value="cod">Cash on Delivery</option></select>
  <p class="err" id="fE"></p><button class="btn" id="place">Place order · ${money(totals().total)}</button>`)}
const api=async(u,b)=>{const r=await fetch(u,b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Server error');return j};
function done(o){st.cart={};coupon=false;save();render();$('#cart').classList.remove('open');
  modal(`<h2>✅ Order placed!</h2><p>Order <b>${o.id}</b> · ${money(o.total)}</p><p class="note">Track it any time under Orders.</p>`)}
async function place(){const c={name:$('#fN').value.trim(),phone:$('#fP').value.trim(),address:$('#fA').value.trim()},m=$('#fPay').value,E=t=>$('#fE').textContent=t;
  if(c.name.length<2||!/^\d{10}$/.test(c.phone)||c.address.length<8)return E('Please enter a valid name, 10-digit phone and full address.');
  $('#place').disabled=true;E('');
  try{const o=await api('/api/order',{items:Object.entries(st.cart).map(([id,q])=>({id:+id,q})),customer:c,coupon:coupon?'WELCOME10':'',method:m});
    st.orders.unshift(o.id);save();
    if(m==='cod')return done(o);
    new Razorpay({key:o.key,amount:o.amount,currency:'INR',order_id:o.rzp,name:'Donyi Thrift Fashion',description:'Order '+o.id,
      prefill:{name:c.name,contact:c.phone},theme:{color:'#d4af37'},
      handler:async r=>{try{await api('/api/verify',{id:o.id,...r});done(o)}catch(e){E('Payment could not be verified. Contact us with order '+o.id)}},
      modal:{ondismiss:()=>{$('#place').disabled=false;E('Payment cancelled. You can try again.')}}}).open();
  }catch(e){$('#place').disabled=false;E(e.message==='Failed to fetch'?'Server not running. Start it with: node server.js':e.message)}}
async function orders(){modal('<h2>Your Orders</h2><p class="note">Loading…</p>');
  try{const l=st.orders.length?await api('/api/orders?ids='+st.orders.join(',')):[];
    $('#mBody').innerHTML='<h2>Your Orders</h2>'+(l.length?l.map(o=>`<div class="ord"><b>${esc(o.id)}</b> · ${esc(o.date)}<br>${o.items.map(i=>esc(i.n)+' ×'+i.q).join(', ')}<br>${money(o.total)} · <b>${esc(o.status)}</b></div>`).join(''):'<p class="note">No orders yet.</p>')}
  catch(e){$('#mBody').innerHTML='<h2>Your Orders</h2><p class="err">Could not load orders. Is the server running?</p>'}}

document.addEventListener('click',e=>{const d=e.target.dataset;
  if(d.cat){cat=d.cat;render()}
  if(d.add){if((st.cart[d.add]||0)<P(+d.add).stock){st.cart[d.add]=(st.cart[d.add]||0)+1;save();renderCart();toast('Added to cart')}else toast('No more in stock')}
  if(d.wish){const i=st.wish.indexOf(+d.wish);i<0?st.wish.push(+d.wish):st.wish.splice(i,1);save();render()}
  if(d.q){st.cart[d.q]=Math.min(P(+d.q).stock,st.cart[d.q]+ +d.d);if(st.cart[d.q]<=0)delete st.cart[d.q];save();renderCart()}
  const id=e.target.id;
  if(id==='cartBtn')$('#cart').classList.add('open');if(id==='closeCart')$('#cart').classList.remove('open');
  if(id==='applyC'){if($('#coupon').value.trim().toUpperCase()==='WELCOME10'){coupon=true;toast('10% off applied')}else toast('Invalid code');renderCart()}
  if(id==='checkout')checkoutForm();if(id==='place')place();if(id==='ordersBtn')orders();
  if(id==='mClose'||id==='modal')$('#modal').classList.remove('show')});
$('#search').oninput=e=>{q=e.target.value.toLowerCase();render()};$('#sort').onchange=render;
/* Load products from the server, then draw the shop */
fetch('/api/products').then(r=>r.json()).then(l=>{PRODUCTS=l;Object.keys(st.cart).forEach(id=>{const p=P(+id);if(!p||p.stock<1)delete st.cart[id]});save();render()})
  .catch(()=>{$('#grid').innerHTML='<p>Shop server is not running. Start it with: node server.js</p>'});

/* 3D tilt on product cards + hero logo (visual only; safe to delete) */
$('#grid').addEventListener('pointermove',e=>{const c=e.target.closest('.pc');if(!c||e.pointerType==='touch')return;
  const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
  c.style.transform=`perspective(700px) rotateY(${x*14}deg) rotateX(${-y*14}deg) translateZ(10px)`;c.style.setProperty('--sx',(x+.5)*100+'%');c.style.setProperty('--sy',(y+.5)*100+'%')});
$('#grid').addEventListener('pointerout',e=>{const c=e.target.closest('.pc');if(c&&!c.contains(e.relatedTarget))c.style.transform=''});
document.addEventListener('pointermove',e=>{const l=$('#heroLogo');if(l&&e.pointerType!=='touch')l.style.transform=`rotateY(${(e.clientX/innerWidth-.5)*28}deg) rotateX(${-(e.clientY/innerHeight-.5)*22}deg)`});
