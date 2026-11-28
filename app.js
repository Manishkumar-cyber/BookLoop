const K={U:"bl2_users",S:"bl2_session",P:"bl2_profiles",L:"bl2_listings",D:"bl2_paid"};
const FEE=10;
const ITEMS=["Marker","Measuring Scale","Compass","Protractor","Divider","Globe","Map","Projector","Microphone","Speaker","Camera","Printer","Photocopier","First Aid Kit","Fire Extinguisher","Weighing Machine"];
const $=s=>document.querySelector(s);
const get=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}};
const set=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){alert("Storage full. Use a smaller photo.")}};
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const qs=new URLSearchParams(location.search);
const me=()=>get(K.S,null);
const prof=()=>(get(K.P,{}))[me()]||null;
const phoneOf=e=>(get(K.U,[]).find(u=>u.email===e)||{}).phone||"";
// Sample listings (demo phone numbers, not real)
const SEED=[
{id:"s1",item:"Compass",desc:"Steel compass box set",cond:"Good",price:60,photo:"",video:"",seller:"demo1@example.com",name:"Aman",inst:"Demo School",phone:"9000000001"},
{id:"s2",item:"Projector",desc:"Portable HD projector, works well",cond:"Used",price:3500,photo:"",video:"",seller:"demo2@example.com",name:"Riya",inst:"Demo College",phone:"9000000002"},
{id:"s3",item:"Globe",desc:"Desk globe, 30 cm",cond:"Like new",price:250,photo:"",video:"",seller:"demo3@example.com",name:"Karan",inst:"Demo University",phone:"9000000003"}];
const listings=()=>get(K.L,SEED);
async function sha(t){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function shrink(file){return new Promise(res=>{if(!file)return res("");const r=new FileReader();r.onload=()=>{const i=new Image();i.onload=()=>{const s=Math.min(1,320/Math.max(i.width,i.height)),c=document.createElement("canvas");c.width=i.width*s;c.height=i.height*s;c.getContext("2d").drawImage(i,0,0,c.width,c.height);res(c.toDataURL("image/jpeg",.6))};i.onerror=()=>res("");i.src=r.result};r.readAsDataURL(file)})}

function guard(pg){
  if(pg==="index"||pg==="login")return true;
  if(!me()){location.replace("login.html");return false}
  if(pg!=="details"&&!prof()){location.replace("details.html");return false}
  return true;
}
function layout(pg){
  const nav=me()?`<a href="home.html">Home</a><a href="#" id="out">Logout</a>`:"";
  document.body.insertAdjacentHTML("afterbegin",`<header><a class="logo" href="index.html">Book<span>Loop</span></a><nav>${nav}</nav></header>`);
  document.body.insertAdjacentHTML("beforeend",`<footer>BookLoop · Buy and sell school and college instruments within your campus.</footer>`);
  const o=$("#out");if(o)o.onclick=e=>{e.preventDefault();localStorage.removeItem(K.S);location.href="index.html"};
}

// Page 1
function indexPage(){$("#start").href=me()&&prof()?"home.html":"login.html"}

// Page 2: email + password + phone (no OTP)
function loginPage(){
  let mode="login";const f=$("#authForm");
  const setMode=m=>{mode=m;$("#phoneWrap").hidden=m==="login";f.phone.required=m==="register";$("#go").textContent=m==="login"?"Login":"Create account";$("#tabL").setAttribute("aria-pressed",m==="login");$("#tabR").setAttribute("aria-pressed",m==="register");$("#err").hidden=true};
  $("#tabL").onclick=()=>setMode("login");$("#tabR").onclick=()=>setMode("register");setMode("login");
  const fail=t=>{$("#err").textContent=t;$("#err").hidden=false};
  f.addEventListener("submit",async e=>{
    e.preventDefault();
    const email=f.email.value.trim().toLowerCase(),pw=f.password.value,users=get(K.U,[]);
    if(pw.length<6)return fail("Password must be at least 6 characters.");
    const h=await sha(email+":"+pw);
    if(mode==="register"){
      if(users.some(u=>u.email===email))return fail("Account already exists. Please login.");
      users.push({email,phone:f.phone.value,h});set(K.U,users);set(K.S,email);location.href="details.html";
    }else{
      if(!users.some(u=>u.email===email&&u.h===h))return fail("Wrong email or password.");
      set(K.S,email);location.href=prof()?"home.html":"details.html";
    }
  });
}

// Page 3: personal details
function detailsPage(){
  const f=$("#detForm"),p=prof();
  if(p)["name","inst","cls","subject"].forEach(k=>f[k].value=p[k]||"");
  f.addEventListener("submit",e=>{e.preventDefault();const all=get(K.P,{});all[me()]=Object.fromEntries(new FormData(f));set(K.P,all);location.href="home.html"});
}

// Page 4a: Buy / Sell
function homePage(){const p=prof();$("#hi").textContent=`Hi ${p.name}, ${p.inst}`}

// Page 4b: search bar + general instruments
function itemsPage(){
  const mode=qs.get("mode")==="sell"?"sell":"buy",all=listings();
  $("#ttl").textContent=mode==="buy"?"What do you want to buy?":"What do you want to sell?";
  const draw=()=>{
    const q=$("#q").value.toLowerCase(),list=ITEMS.filter(n=>n.toLowerCase().includes(q));
    $("#grid").innerHTML=list.length?list.map(n=>{const c=all.filter(l=>l.item===n).length;
      return `<a class="card item" href="${mode}.html?item=${encodeURIComponent(n)}"><h3>${esc(n)}</h3>${mode==="buy"?`<span class="muted">${c} listed</span>`:""}</a>`}).join(""):`<div class="empty">No item found.</div>`;
  };
  $("#q").addEventListener("input",draw);draw();
}
function itemOr(){const it=qs.get("item");if(!ITEMS.includes(it)){location.replace("items.html");return null}return it}

// Page 5 (buy): pay platform fee, then show seller details
function buyPage(){
  const item=itemOr();if(!item)return;
  $("#ttl").textContent="Buy: "+item;$("#fee").textContent=FEE;
  const paid=()=>get(K.D,{})[me()]||[];
  const card=b=>{
    const img=b.photo&&b.photo.startsWith("data:image/")?`<img src="${b.photo}" alt="${esc(b.item)}">`:"";
    const vid=b.video?`<a href="${esc(b.video)}" target="_blank" rel="noopener">Watch video</a>`:"";
    let act;
    if(b.seller===me())act=`<span class="muted">Your listing</span>`;
    else if(paid().includes(b.id))act=`<div class="msg"><b>${esc(b.name)}</b> · ${esc(b.inst)}<br>Mobile: <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a> · <a href="https://wa.me/91${esc(b.phone)}" target="_blank" rel="noopener">WhatsApp</a></div>`;
    else act=`<button class="btn" data-pay="${esc(b.id)}">Pay ₹${FEE} to see seller details</button>`;
    return `<article class="card">${img}<h3>${esc(b.item)}</h3><div><span class="tag">${esc(b.cond)}</span></div><div class="price">₹${esc(b.price)}</div><div class="muted">${esc(b.desc)}</div>${vid}${act}</article>`;
  };
  const draw=()=>{const mine=$("#mine").checked,p=prof();
    const l=listings().filter(b=>b.item===item&&(!mine||b.inst===p.inst));
    $("#list").innerHTML=l.length?l.map(card).join(""):`<div class="empty">No ${esc(item)} listed yet.</div>`};
  $("#mine").addEventListener("input",draw);draw();
  document.addEventListener("click",e=>{
    const b=e.target.closest("[data-pay]");if(!b)return;
    // DEMO payment. Replace this confirm() with Razorpay/UPI checkout and verify on a server.
    if(!confirm(`Demo payment: pay ₹${FEE} platform fee?`))return;
    const d=get(K.D,{});d[me()]=[...paid(),b.dataset.pay];set(K.D,d);draw();
  });
}

// Page 5 (sell): upload photo/video/details, final submit
function sellPage(){
  const item=itemOr();if(!item)return;
  $("#ttl").textContent="Sell: "+item;
  const f=$("#sellForm");
  f.addEventListener("submit",async e=>{
    e.preventDefault();
    const photo=await shrink(f.photo.files[0]),video=f.video.value.trim();
    if(!photo&&!video){$("#err").hidden=false;return}
    $("#err").hidden=true;
    const p=prof(),l=listings();
    l.unshift({id:Date.now().toString(36),item,desc:f.desc.value,cond:f.cond.value,price:Number(f.price.value),photo,video,seller:me(),name:p.name,inst:p.inst,phone:phoneOf(me())});
    set(K.L,l);f.reset();$("#done").hidden=false;
  });
}

document.addEventListener("DOMContentLoaded",()=>{
  const pg=document.body.dataset.page;
  if(!guard(pg))return;
  layout(pg);
  ({index:indexPage,login:loginPage,details:detailsPage,home:homePage,items:itemsPage,buy:buyPage,sell:sellPage})[pg]();
});
