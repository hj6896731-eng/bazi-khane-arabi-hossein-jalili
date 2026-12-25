const COOKIE="__Host-bazi_admin",SESSION_SECONDS=43200,GUEST_COOKIE="__Host-bazi_guest",GUEST_SECONDS=2592000;
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const cookieVal=(r,n)=>(r.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(n+"="))?.slice(n.length+1);
const enc=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function hmac(v,s){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(s),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return enc(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(v)))}
async function verifyHmac(v,sig,s){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(s),{name:"HMAC",hash:"SHA-256"},false,["verify"]);return crypto.subtle.verify("HMAC",k,dec(sig),new TextEncoder().encode(v))}
async function hashText(v){return enc(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))}
const guestCookie=(v,age)=>GUEST_COOKIE+"="+v+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age;
async function getOrCreateGuest(request,env,displayName,grade){
 if(!env.SESSION_SECRET)throw Error("تنظیمات نشست هنوز کامل نشده است.");
 const raw=cookieVal(request,GUEST_COOKIE);
 if(raw){try{
  const [token,sig]=raw.split(".");
  if(token&&sig&&await verifyHmac("guest:"+token,sig,env.SESSION_SECRET)){
   const hash=await hashText(token);
   const row=await env.DB.prepare("SELECT p.id,p.display_name,p.grade FROM guest_sessions s JOIN players p ON p.id=s.player_id WHERE s.session_hash=? AND s.expires_at>? AND p.is_active=1").bind(hash,Math.floor(Date.now()/1000)).first();
   if(row){await env.DB.prepare("UPDATE players SET display_name=?,grade=? WHERE id=? AND identity_type='guest'").bind(displayName,grade,row.id).run();return{player:{...row,display_name,grade},cookie:null};}
   await env.DB.prepare("DELETE FROM guest_sessions WHERE session_hash=?").bind(hash).run();
  }
 }catch{}}
 const id=crypto.randomUUID();
 const token=enc(crypto.getRandomValues(new Uint8Array(32)));
 const sig=await hmac("guest:"+token,env.SESSION_SECRET);
 const hash=await hashText(token);
 const suffix=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000);
 const safeName=String(displayName||"").trim();
 if(!safeName||safeName.length>70)throw Error("نام نمایشی باید بین ۱ تا ۷۰ نویسه باشد.");
 const display_name=safeName;
 const expires=Math.floor(Date.now()/1000)+GUEST_SECONDS;
 await env.DB.prepare("INSERT INTO players(id,display_name,grade,identity_type) VALUES(?,?,?,'guest')").bind(id,display_name,grade).run();
 await env.DB.prepare("INSERT INTO guest_sessions(session_hash,player_id,expires_at) VALUES(?,?,?)").bind(hash,id,expires).run();
 return{player:{id,display_name,grade},cookie:guestCookie(token+"."+sig,GUEST_SECONDS)};
}

async function getGuestPlayer(request,env){
 if(!env.SESSION_SECRET)throw Error("تنظیمات نشست هنوز کامل نشده است.");
 const raw=cookieVal(request,GUEST_COOKIE);if(!raw) return null;
 const [token,sig]=raw.split(".");if(!token||!sig||!await verifyHmac("guest:"+token,sig,env.SESSION_SECRET))return null;
 const hash=await hashText(token);
 return await env.DB.prepare("SELECT p.id,p.display_name,p.grade FROM guest_sessions s JOIN players p ON p.id=s.player_id WHERE s.session_hash=? AND s.expires_at>? AND p.is_active=1").bind(hash,Math.floor(Date.now()/1000)).first();
}
async function issue(secret){const p=enc(new TextEncoder().encode(JSON.stringify({exp:Math.floor(Date.now()/1000)+SESSION_SECONDS,role:"admin"})));return p+"."+await hmac(p,secret)}
async function authorized(r,secret){try{const t=cookieVal(r,COOKIE);if(!t||!secret)return false;const [p,s]=t.split(".");if(!p||!s)return false;const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);if(!await crypto.subtle.verify("HMAC",k,dec(s),new TextEncoder().encode(p)))return false;const d=JSON.parse(new TextDecoder().decode(dec(p)));return d.role==="admin"&&d.exp>Math.floor(Date.now()/1000)}catch{return false}}
const cookie=(v,age)=>`${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const originOK=r=>!r.headers.get("Origin")||r.headers.get("Origin")===new URL(r.url).origin;
async function readBody(r){try{return await r.json()}catch{throw Error("دادهٔ ارسالی معتبر نیست.")}}
function clean(x){const name=String(x.name||"").trim().slice(0,70),creator=String(x.creator||"").trim().slice(0,70),grade=String(x.grade||"");let url;try{const u=new URL(String(x.url||""));if(!["http:","https:"].includes(u.protocol))throw 0;url=u.href}catch{throw Error("پیوند بازی معتبر نیست.")}if(!name)throw Error("نام بازی الزامی است.");if(!["7","8","9"].includes(grade))throw Error("پایه معتبر نیست.");return{name,creator,grade,url}}
export default{async fetch(request,env){const u=new URL(request.url),p=u.pathname,m=request.method;
if(p.startsWith("/api/")){
if(m==="POST"&&p==="/api/guest/start"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);try{const b=await readBody(request);const displayName=String(b.displayName||"").trim(),grade=String(b.grade||"");if(!displayName||displayName.length>70)return json({error:"یک نام معتبر (۱ تا ۷۰ نویسه) وارد کنید."},400);if(!["7","8","9"].includes(grade))return json({error:"پایهٔ تحصیلی را انتخاب کنید."},400);const g=await getOrCreateGuest(request,env,displayName,grade);return json({ok:true,player:g.player},200,g.cookie?{"set-cookie":g.cookie}:{})}catch(e){return json({error:e.message||"ورود مهمان انجام نشد."},503)}}
if(m==="GET"&&p==="/api/me"){try{const player=await getGuestPlayer(request,env);return player?json({ok:true,player}):json({error:"نشست مهمان معتبر نیست."},401)}catch(e){return json({error:e.message||"دریافت پروفایل انجام نشد."},503)}}
if(m==="PATCH"&&p==="/api/me/name"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);try{const player=await getGuestPlayer(request,env);if(!player)return json({error:"نشست مهمان معتبر نیست."},401);const b=await readBody(request),name=String(b.displayName||"").trim();if(!name||name.length>70)return json({error:"نام باید بین ۱ تا ۷۰ نویسه باشد."},400);await env.DB.prepare("UPDATE players SET display_name=? WHERE id=? AND identity_type='guest'").bind(name,player.id).run();return json({ok:true,player:{id:player.id,display_name:name,grade:player.grade}})}catch(e){return json({error:e.message||"تغییر نام انجام نشد."},503)}}
if(m==="PATCH"&&p==="/api/me/grade"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);try{const player=await getGuestPlayer(request,env);if(!player)return json({error:"نشست مهمان معتبر نیست."},401);const b=await readBody(request),grade=String(b.grade||"");if(!["7","8","9"].includes(grade))return json({error:"پایهٔ تحصیلی معتبر نیست."},400);await env.DB.prepare("UPDATE players SET grade=? WHERE id=? AND identity_type='guest'").bind(grade,player.id).run();return json({ok:true,player:{id:player.id,display_name:player.display_name,grade}})}catch(e){return json({error:e.message||"تغییر پایه انجام نشد."},503)}}
if(m==="GET"&&p==="/api/games"){const {results=[]}=await env.DB.prepare("SELECT id,name,creator,grade,url,created_at FROM games ORDER BY created_at DESC").all();return json({games:results})}
if(m==="POST"&&p==="/api/login"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);if(!env.ADMIN_PASSWORD||!env.SESSION_SECRET)return json({error:"تنظیمات مدیر هنوز کامل نشده است."},503);const b=await readBody(request);if(typeof b.password!=="string"||b.password.length>256)return json({error:"رمز نادرست است."},401);const a=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(b.password))),z=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.ADMIN_PASSWORD)));let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^z[i];if(diff)return json({error:"رمز نادرست است."},401);return json({ok:true},200,{"set-cookie":cookie(await issue(env.SESSION_SECRET),SESSION_SECONDS)})}
if(m==="POST"&&p==="/api/logout")return json({ok:true},200,{"set-cookie":cookie("",0)});
if(["POST","PUT","DELETE"].includes(m)&&p.startsWith("/api/games")){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);if(!await authorized(request,env.SESSION_SECRET))return json({error:"ابتدا وارد مدیریت شوید."},401);
if(p==="/api/games"&&m==="POST"){const g=clean(await readBody(request)),id=crypto.randomUUID();await env.DB.prepare("INSERT INTO games(id,name,creator,grade,url) VALUES(?,?,?,?,?)").bind(id,g.name,g.creator,g.grade,g.url).run();return json({ok:true,id},201)}
const match=p.match(/^\/api\/games\/([0-9a-f-]{36})$/i);if(!match)return json({error:"مسیر درخواست پیدا نشد."},404);const id=match[1];if(m==="DELETE"){await env.DB.prepare("DELETE FROM games WHERE id=?").bind(id).run();return json({ok:true})}const g=clean(await readBody(request));await env.DB.prepare("UPDATE games SET name=?,creator=?,grade=?,url=? WHERE id=?").bind(g.name,g.creator,g.grade,g.url,id).run();return json({ok:true})}
return json({error:"مسیر پیدا نشد."},404)}
return env.ASSETS.fetch(request)}};