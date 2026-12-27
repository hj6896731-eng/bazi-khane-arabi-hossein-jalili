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
   if(row){await env.DB.prepare("UPDATE players SET display_name=?,grade=?,last_seen_at=? WHERE id=? AND identity_type='guest'").bind(displayName,grade,Math.floor(Date.now()/1000),row.id).run();return{player:{...row,display_name,grade},cookie:null};}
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
 await env.DB.prepare("INSERT INTO players(id,display_name,grade,identity_type,last_seen_at) VALUES(?,?,?,'guest',?)").bind(id,display_name,grade,Math.floor(Date.now()/1000)).run();
 await env.DB.prepare("INSERT INTO guest_sessions(session_hash,player_id,expires_at) VALUES(?,?,?)").bind(hash,id,expires).run();
 return{player:{id,display_name,grade},cookie:guestCookie(token+"."+sig,GUEST_SECONDS)};
}

async function getGuestPlayer(request,env){
 if(!env.SESSION_SECRET)throw Error("تنظیمات نشست هنوز کامل نشده است.");
 const raw=cookieVal(request,GUEST_COOKIE);if(!raw) return null;
 const [token,sig]=raw.split(".");if(!token||!sig||!await verifyHmac("guest:"+token,sig,env.SESSION_SECRET))return null;
 const hash=await hashText(token);
 const now=Math.floor(Date.now()/1000),player=await env.DB.prepare("SELECT p.id,p.display_name,p.grade FROM guest_sessions s JOIN players p ON p.id=s.player_id WHERE s.session_hash=? AND s.expires_at>? AND p.is_active=1").bind(hash,now).first();if(player)await env.DB.prepare("UPDATE players SET last_seen_at=? WHERE id=?").bind(now,player.id).run();return player;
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
if(m==="GET"&&p==="/api/me/progress"){try{
 const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
 const now=Math.floor(Date.now()/1000);
 const rows=await env.DB.batch([
  env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM xp_transactions WHERE player_id=?").bind(me.id),
  env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM wallet_transactions WHERE player_id=?").bind(me.id),
  env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM league_point_transactions WHERE player_id=?").bind(me.id),
  env.DB.prepare("SELECT SUM(CASE WHEN (m.player_a=? AND r.outcome='a_win') OR (m.player_b=? AND r.outcome='b_win') THEN 1 ELSE 0 END) AS wins,SUM(CASE WHEN (m.player_a=? AND r.outcome='b_win') OR (m.player_b=? AND r.outcome='a_win') THEN 1 ELSE 0 END) AS losses,SUM(CASE WHEN r.outcome='draw' THEN 1 ELSE 0 END) AS draws FROM matches m JOIN league_match_results r ON r.match_id=m.id WHERE m.mode='league' AND (m.player_a=? OR m.player_b=?)").bind(me.id,me.id,me.id,me.id,me.id,me.id)
 ]);
 const xp=Number(rows[0].results?.[0]?.total||0),coins=Number(rows[1].results?.[0]?.total||0),leaguePoints=Number(rows[2].results?.[0]?.total||0),stats=rows[3].results?.[0]||{};
 let level=1,remaining=xp;while(true){const need=level<=5?100:level<=10?150:level<=15?200:250;if(remaining<need)break;remaining-=need;level++;}
 return json({ok:true,player:{id:me.id,displayName:me.display_name,grade:me.grade},xp,level,xpIntoLevel:remaining,xpForNextLevel:level<=5?100:level<=10?150:level<=15?200:250,coins,leaguePoints,rankStats:{wins:Number(stats.wins||0),losses:Number(stats.losses||0),draws:Number(stats.draws||0)},asOf:now});
 }catch(e){return json({error:e.message||"دریافت پیشرفت بازیکن انجام نشد."},503)}}
if(m==="GET"&&p==="/api/league/leaderboard"){try{
 const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
 const {results=[]}=await env.DB.prepare("SELECT p.id,p.display_name,p.grade,p.last_seen_at,COALESCE((SELECT SUM(amount) FROM league_point_transactions lp WHERE lp.player_id=p.id),0) AS league_points,COALESCE((SELECT SUM(amount) FROM xp_transactions xp WHERE xp.player_id=p.id),0) AS xp,(SELECT COUNT(*) FROM matches m JOIN league_match_results r ON r.match_id=m.id WHERE m.mode='league' AND ((m.player_a=p.id AND r.outcome='a_win') OR (m.player_b=p.id AND r.outcome='b_win'))) AS wins,(SELECT COUNT(*) FROM matches m JOIN league_match_results r ON r.match_id=m.id WHERE m.mode='league' AND ((m.player_a=p.id AND r.outcome='b_win') OR (m.player_b=p.id AND r.outcome='a_win'))) AS losses,(SELECT COUNT(*) FROM matches m JOIN league_match_results r ON r.match_id=m.id WHERE m.mode='league' AND r.outcome='draw' AND (m.player_a=p.id OR m.player_b=p.id)) AS draws FROM players p WHERE p.is_active=1 AND p.grade=? ORDER BY league_points DESC,xp DESC,p.created_at ASC LIMIT 100").bind(me.grade).all();
 const rows=results.map(p=>{let remaining=Number(p.xp||0),level=1;while(true){const need=level<=5?100:level<=10?150:level<=15?200:250;if(remaining<need)break;remaining-=need;level++;}return{id:p.id,name:p.display_name,grade:p.grade,level,xp:Number(p.xp||0),leaguePoints:Number(p.league_points||0),wins:Number(p.wins||0),losses:Number(p.losses||0),draws:Number(p.draws||0),lastSeenAt:p.last_seen_at,isMe:p.id===me.id};});
 rows.sort((a,b)=>b.leaguePoints-a.leaguePoints||b.xp-a.xp||a.name.localeCompare(b.name,"fa"));
 return json({ok:true,grade:me.grade,players:rows,asOf:Math.floor(Date.now()/1000)});
 }catch(e){return json({error:e.message||"دریافت رده‌بندی لیگ انجام نشد."},503)}}

function selectLeagueQuestions(rows,seed){
 let h=2166136261;
 for(let i=0;i<seed.length;i++)h=Math.imul(h^seed.charCodeAt(i),16777619);
 const random=()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return(h>>>0)/4294967296};
 const list=[...rows];
 for(let i=list.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
 return list.slice(0,15);
}

if(m==="GET"&&p==="/api/league/match"){
 try{
  const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
  const matchId=String(u.searchParams.get("matchId")||"");
  if(!matchId||matchId.length>80)return json({error:"شناسهٔ مسابقه معتبر نیست."},400);
  const match=await env.DB.prepare("SELECT m.id,m.grade,m.status,m.player_a,m.player_b,m.started_at,m.deadline_at,a.display_name AS player_a_name,b.display_name AS player_b_name FROM matches m JOIN players a ON a.id=m.player_a JOIN players b ON b.id=m.player_b WHERE m.id=? AND m.mode='league' AND (m.player_a=? OR m.player_b=?)").bind(matchId,me.id,me.id).first();
  if(!match)return json({error:"این مسابقه برای حساب شما پیدا نشد."},404);
  if(match.status!=="active")return json({ok:true,status:match.status});
  const now=Math.floor(Date.now()/1000);
  if(Number(match.deadline_at||0)<=now)return json({ok:true,status:"expired",deadlineAt:match.deadline_at});
  const opponentId=match.player_a===me.id?match.player_b:match.player_a;
  const rows=await env.DB.batch([
   env.DB.prepare("SELECT question_no,question_id,lesson_no,section,prompt,options_json FROM league_match_questions WHERE match_id=? ORDER BY question_no").bind(matchId),
   env.DB.prepare("SELECT question_no,is_correct FROM league_match_answers WHERE match_id=? AND player_id=? ORDER BY question_no").bind(matchId,me.id),
   env.DB.prepare("SELECT COUNT(*) AS total FROM league_match_answers WHERE match_id=? AND player_id=?").bind(matchId,opponentId)
  ]);
  const questions=rows[0].results||[],answers=rows[1].results||[],opponentCount=Number(rows[2].results?.[0]?.total||0);
  if(questions.length!==15)return json({error:"مجموعهٔ سؤال‌های این مسابقه کامل نیست."},503);
  const nextNo=answers.length+1,question=questions.find(q=>Number(q.question_no)===nextNo);
  return json({ok:true,status:"active",match:{id:match.id,grade:match.grade,startedAt:match.started_at,deadlineAt:match.deadline_at,opponentName:match.player_a===me.id?match.player_b_name:match.player_a_name},progress:{answered:answers.length,total:15,correct:answers.reduce((n,a)=>n+Number(a.is_correct||0),0),opponentAnswered:opponentCount},question:question?{number:Number(question.question_no),id:question.question_id,lessonNo:Number(question.lesson_no),section:question.section,prompt:question.prompt,options:JSON.parse(question.options_json)}:null});
 }catch(e){return json({error:e.message||"دریافت وضعیت مسابقه انجام نشد."},503)}
}

if(m==="POST"&&p==="/api/league/match/answer"){
 if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
 try{
  const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
  const body=await readBody(request),matchId=String(body.matchId||""),questionId=String(body.questionId||"");
  const questionNo=Number(body.questionNo),answerIndex=Number(body.answerIndex);
  if(!matchId||matchId.length>80||!questionId||questionId.length>80||!Number.isInteger(questionNo)||questionNo<1||questionNo>15||!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>5)return json({error:"پاسخ ارسالی معتبر نیست."},400);
  const match=await env.DB.prepare("SELECT id,deadline_at,status FROM matches WHERE id=? AND mode='league' AND (player_a=? OR player_b=?)").bind(matchId,me.id,me.id).first();
  if(!match)return json({error:"این مسابقه برای حساب شما پیدا نشد."},404);
  if(match.status!=="active"||Number(match.deadline_at||0)<=Math.floor(Date.now()/1000))return json({error:"زمان پاسخ‌گویی این مسابقه به پایان رسیده است."},409);
  const question=await env.DB.prepare("SELECT question_id,options_json,correct_index FROM league_match_questions WHERE match_id=? AND question_no=?").bind(matchId,questionNo).first();
  if(!question||question.question_id!==questionId)return json({error:"این سؤال متعلق به مسابقهٔ شما نیست."},400);
  const options=JSON.parse(question.options_json);
  if(answerIndex>=options.length)return json({error:"گزینهٔ انتخاب‌شده معتبر نیست."},400);
  const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM league_match_answers WHERE match_id=? AND player_id=?").bind(matchId,me.id).first();
  if(Number(count?.total||0)!==questionNo-1)return json({error:"پاسخ سؤال قبلی هنوز ثبت نشده یا این سؤال قبلاً پاسخ داده شده است."},409);
  const inserted=await env.DB.prepare("INSERT INTO league_match_answers(match_id,player_id,question_no,question_id,answer_value,is_correct,answered_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(match_id,player_id,question_no) DO NOTHING").bind(matchId,me.id,questionNo,questionId,String(answerIndex),answerIndex===Number(question.correct_index)?1:0,Math.floor(Date.now()/1000)).run();
  if(Number(inserted.meta?.changes||0)!==1)return json({error:"پاسخ این سؤال قبلاً ثبت شده است."},409);
  const progress=await env.DB.prepare("SELECT COUNT(*) AS answered,SUM(is_correct) AS correct FROM league_match_answers WHERE match_id=? AND player_id=?").bind(matchId,me.id).first();
  return json({ok:true,recorded:true,progress:{answered:Number(progress?.answered||0),total:15,correct:Number(progress?.correct||0)}});
 }catch(e){return json({error:e.message||"ثبت پاسخ انجام نشد."},503)}
}

if(m==="POST"&&p==="/api/league/queue/cancel"){
 if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
 try{
  const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
  const result=await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE player_id=? AND status='queued'").bind(me.id).run();
  return json({ok:true,cancelled:Number(result.meta?.changes||0)===1});
 }catch(e){return json({error:e.message||"خروج از صف انجام نشد."},503)}
}
if((m==="POST"||m==="GET")&&p==="/api/league/queue"){
 if(m==="POST"&&!originOK(request))return json({error:"درخواست نامعتبر است."},403);
 let me;
 try{me=await getGuestPlayer(request,env)}catch(e){return json({error:e.message||"بررسی نشست انجام نشد."},503)}
 if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
 const now=Math.floor(Date.now()/1000),grade=String(me.grade||"");
 let curriculumThrough=0;
 if(!["7","8","9"].includes(grade))return json({error:"پایهٔ تحصیلی حساب معتبر نیست؛ دوباره وارد شو."},400);
 if(m==="GET"){
  try{
   await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE player_id=? AND status='queued' AND grade<>?").bind(me.id,grade).run();
   await env.DB.prepare("UPDATE league_match_queue SET expires_at=? WHERE player_id=? AND grade=? AND status='queued' AND expires_at>?").bind(now+120,me.id,grade,now).run();
   const active=await env.DB.prepare("SELECT m.id,m.status,m.grade,m.player_a,m.player_b,m.started_at,m.deadline_at,m.curriculum_through,a.display_name AS player_a_name,b.display_name AS player_b_name FROM matches m JOIN players a ON a.id=m.player_a JOIN players b ON b.id=m.player_b WHERE m.mode='league' AND m.status='active' AND (m.player_a=? OR m.player_b=?) ORDER BY m.created_at DESC LIMIT 1").bind(me.id,me.id).first();
   if(active)return json({ok:true,status:"matched",match:{id:active.id,grade:active.grade,curriculumThrough:Number(active.curriculum_through||0),startedAt:active.started_at,deadlineAt:active.deadline_at,opponentId:active.player_a===me.id?active.player_b:active.player_a,opponentName:active.player_a===me.id?active.player_b_name:active.player_a_name}});
   const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   const curriculum=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(grade,settings?.academic_year||"1405-1406").first();
   curriculumThrough=Number(curriculum?.activated_through||0);
   const bankCount=await env.DB.prepare("SELECT COUNT(*) AS total FROM question_bank WHERE grade=? AND lesson_no BETWEEN 1 AND ?").bind(grade,curriculumThrough).first();
   const questionCount=Number(bankCount?.total||0);
   if(curriculumThrough>0&&questionCount<15)return json({ok:true,status:"questions_missing",grade,curriculumThrough,questionCount,requiredQuestions:15,error:"برای شروع مسابقه، دست‌کم ۱۵ سؤال واقعی از درس‌های فعال این پایه لازم است."});
   const queued=await env.DB.prepare("SELECT grade,queued_at,expires_at FROM league_match_queue WHERE player_id=? AND grade=? AND status='queued' AND expires_at>?").bind(me.id,grade,now).first();
   if(curriculumThrough<1){if(queued)await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE player_id=? AND status='queued'").bind(me.id).run();return json({ok:true,status:"locked",grade,curriculumThrough:0,error:"هنوز هیچ درسی برای مسابقات این پایه فعال نشده است."})}
   return json({ok:true,status:queued?"waiting":"not_queued",grade,curriculumThrough,queuedAt:queued?.queued_at||null,expiresAt:queued?.expires_at||null});
  }catch(e){return json({error:e.message||"وضعیت صف دریافت نشد."},503)}
 }
 const lockToken=crypto.randomUUID();
 let locked=false,opponentId=null,createdMatchId=null,opponentMarked=false;
 try{
  const lock=await env.DB.prepare("INSERT INTO league_match_locks(grade,lock_token,locked_until) VALUES(?,?,?) ON CONFLICT(grade) DO UPDATE SET lock_token=excluded.lock_token,locked_until=excluded.locked_until WHERE league_match_locks.locked_until<=? RETURNING lock_token").bind(grade,lockToken,now+15,now).first();
  if(!lock)return json({error:"صف این پایه در حال پردازش است؛ چند لحظهٔ دیگر دوباره تلاش کن."},409);
  locked=true;
  await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE grade=? AND status='queued' AND expires_at<=?").bind(grade,now).run();
  await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE player_id=? AND status='queued' AND grade<>?").bind(me.id,grade).run();
  const active=await env.DB.prepare("SELECT m.id,m.grade,m.player_a,m.player_b,m.started_at,m.deadline_at,m.curriculum_through,a.display_name AS player_a_name,b.display_name AS player_b_name FROM matches m JOIN players a ON a.id=m.player_a JOIN players b ON b.id=m.player_b WHERE m.mode='league' AND m.status='active' AND (m.player_a=? OR m.player_b=?) ORDER BY m.created_at DESC LIMIT 1").bind(me.id,me.id).first();
  if(active)return json({ok:true,status:"matched",match:{id:active.id,grade:active.grade,curriculumThrough:Number(active.curriculum_through||0),startedAt:active.started_at,deadlineAt:active.deadline_at,opponentId:active.player_a===me.id?active.player_b:active.player_a,opponentName:active.player_a===me.id?active.player_b_name:active.player_a_name}});
  const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
  const curriculum=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(grade,settings?.academic_year||"1405-1406").first();
  curriculumThrough=Number(curriculum?.activated_through||0);
  if(curriculumThrough<1){await env.DB.prepare("UPDATE league_match_queue SET status='cancelled' WHERE player_id=? AND status='queued'").bind(me.id).run();return json({error:"هنوز هیچ درسی برای مسابقات این پایه فعال نشده است."},403)}
  const questionPoolResult=await env.DB.prepare("SELECT id,lesson_no,section,prompt,options_json,correct_index FROM question_bank WHERE grade=? AND lesson_no BETWEEN 1 AND ? ORDER BY lesson_no,section,id").bind(grade,curriculumThrough).all();
  const availableQuestions=questionPoolResult.results||[];
  if(availableQuestions.length<15)return json({error:"برای شروع مسابقه، دست‌کم ۱۵ سؤال واقعی از درس‌های فعال این پایه لازم است. تعداد فعلی: "+availableQuestions.length},409);
  const existing=await env.DB.prepare("SELECT grade,queued_at,expires_at FROM league_match_queue WHERE player_id=? AND status='queued' AND expires_at>?").bind(me.id,now).first();
  if(existing){
   await env.DB.prepare("UPDATE league_match_queue SET expires_at=? WHERE player_id=? AND status='queued'").bind(now+120,me.id).run();
   return json({ok:true,status:"waiting",grade,queuedAt:existing.queued_at,expiresAt:now+120});
  }
  const opponent=await env.DB.prepare("SELECT q.player_id FROM league_match_queue q JOIN players p ON p.id=q.player_id WHERE q.grade=? AND q.status='queued' AND q.expires_at>? AND q.player_id<>? AND p.grade=q.grade AND p.is_active=1 AND NOT EXISTS(SELECT 1 FROM matches m WHERE m.mode='league' AND m.status='active' AND (m.player_a=q.player_id OR m.player_b=q.player_id)) ORDER BY q.queued_at ASC LIMIT 1").bind(grade,now,me.id).first();
  if(!opponent){
   await env.DB.prepare("INSERT INTO league_match_queue(player_id,grade,status,queued_at,expires_at,match_id) VALUES(?,?,'queued',?,?,NULL) ON CONFLICT(player_id) DO UPDATE SET grade=excluded.grade,status='queued',queued_at=excluded.queued_at,expires_at=excluded.expires_at,match_id=NULL").bind(me.id,grade,now,now+120).run();
   return json({ok:true,status:"waiting",grade,queuedAt:now,expiresAt:now+120},202);
  }
  opponentId=opponent.player_id;
  const update=await env.DB.prepare("UPDATE league_match_queue SET status='matched',match_id=NULL WHERE player_id=? AND grade=? AND status='queued' AND expires_at>?").bind(opponentId,grade,now).run();
  if(Number(update.meta?.changes||0)!==1)return json({error:"بازیکن دیگری هم‌زمان از صف خارج شد؛ دوباره تلاش کن."},409);
  opponentMarked=true;
  createdMatchId=crypto.randomUUID();
  const playerA=opponentId,playerB=me.id,deadline=now+600;
  await env.DB.prepare("INSERT INTO matches(id,mode,status,grade,player_a,player_b,created_at,started_at,deadline_at,curriculum_through) VALUES(?,'league','active',?,?,?,?,?,?,?)").bind(createdMatchId,grade,playerA,playerB,now,now,deadline,curriculumThrough).run();
  await env.DB.prepare("UPDATE league_match_queue SET match_id=? WHERE player_id=? AND status='matched' AND match_id IS NULL").bind(createdMatchId,opponentId).run();
  const totals=await env.DB.batch([
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM xp_transactions WHERE player_id=?").bind(playerA),
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM xp_transactions WHERE player_id=?").bind(playerB),
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM league_point_transactions WHERE player_id=?").bind(playerA),
   env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM league_point_transactions WHERE player_id=?").bind(playerB)
  ]);
  const snap=[0,1,2,3].map(i=>Number(totals[i].results?.[0]?.total||0));
  const selectedQuestions=selectLeagueQuestions(availableQuestions,createdMatchId);
  const snapshotStatements=[
   env.DB.prepare("INSERT INTO league_match_snapshots(match_id,player_a_xp,player_b_xp,player_a_league_points,player_b_league_points,captured_at) VALUES(?,?,?,?,?,?)").bind(createdMatchId,snap[0],snap[1],snap[2],snap[3],now),
   ...selectedQuestions.map((q,index)=>env.DB.prepare("INSERT INTO league_match_questions(match_id,question_no,question_id,lesson_no,section,prompt,options_json,correct_index) VALUES(?,?,?,?,?,?,?,?)").bind(createdMatchId,index+1,q.id,Number(q.lesson_no),q.section,q.prompt,q.options_json,Number(q.correct_index)))
  ];
  await env.DB.batch(snapshotStatements);
  await env.DB.prepare("INSERT INTO league_match_queue(player_id,grade,status,queued_at,expires_at,match_id) VALUES(?,?,'matched',?,?,?) ON CONFLICT(player_id) DO UPDATE SET grade=excluded.grade,status='matched',queued_at=excluded.queued_at,expires_at=excluded.expires_at,match_id=excluded.match_id").bind(me.id,grade,now,deadline,createdMatchId).run();
  const rival=await env.DB.prepare("SELECT display_name FROM players WHERE id=?").bind(opponentId).first();
  return json({ok:true,status:"matched",match:{id:createdMatchId,grade,startedAt:now,deadlineAt:deadline,opponentId,opponentName:rival?.display_name||"حریف"}},201);
 }catch(e){
  if(createdMatchId){try{await env.DB.prepare("UPDATE league_match_queue SET status='queued',match_id=NULL WHERE player_id=? AND status='matched' AND match_id=?").bind(me.id,createdMatchId).run()}catch{}}
  if(opponentMarked&&opponentId){
   try{await env.DB.prepare("UPDATE league_match_queue SET status='queued',match_id=NULL WHERE player_id=? AND status='matched' AND (match_id IS NULL OR match_id=?)").bind(opponentId,createdMatchId||"").run()}catch{}
  }
  if(createdMatchId){try{await env.DB.prepare("DELETE FROM matches WHERE id=? AND mode='league'").bind(createdMatchId).run()}catch{}}
  return json({error:e.message||"ورود به صف مسابقه انجام نشد."},503);
 }finally{
  if(locked){try{await env.DB.prepare("DELETE FROM league_match_locks WHERE grade=? AND lock_token=?").bind(grade,lockToken).run()}catch{}}
 }
}

if(m==="GET"&&p==="/api/players"){try{const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);const q=String(u.searchParams.get("search")||"").trim().slice(0,40),now=Math.floor(Date.now()/1000);const {results=[]}=await env.DB.prepare("SELECT id,display_name,grade,last_seen_at FROM players WHERE is_active=1 AND grade=? AND id<>? AND last_seen_at>? AND (?='' OR display_name LIKE ?) ORDER BY last_seen_at DESC,display_name COLLATE NOCASE LIMIT 30").bind(me.grade,me.id,now-604800,q,"%"+q+"%").all();return json({players:results.map(x=>({id:x.id,name:x.display_name,grade:x.grade,lastSeenAt:x.last_seen_at}))})}catch(e){return json({error:e.message||"فهرست بازیکنان دریافت نشد."},503)}}
if(m==="POST"&&p==="/api/friendly/invitations"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);try{const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);const b=await readBody(request),to=String(b.playerId||"");if(!/^[0-9a-f-]{36}$/i.test(to)||to===me.id)return json({error:"بازیکن انتخاب‌شده معتبر نیست."},400);const now=Math.floor(Date.now()/1000),target=await env.DB.prepare("SELECT id,grade,is_active,last_seen_at FROM players WHERE id=?").bind(to).first();if(!target||target.is_active!==1||target.grade!==me.grade||Number(target.last_seen_at||0)<now-604800)return json({error:"این بازیکن در دسترس نیست یا پایهٔ تحصیلی‌اش با تو یکی نیست."},404);const active=await env.DB.prepare("SELECT id FROM invitations WHERE from_player=? AND to_player=? AND status='pending' AND expires_at>?").bind(me.id,to,now).first();if(active)return json({error:"برای این بازیکن دعوت در انتظار پاسخ داری."},409);const reverse=await env.DB.prepare("SELECT id FROM invitations WHERE from_player=? AND to_player=? AND status='pending' AND expires_at>?").bind(to,me.id,now).first();if(reverse)return json({error:"این بازیکن قبلاً برایت دعوت فرستاده است؛ دعوت دریافتی را بررسی کن."},409);const id=crypto.randomUUID(),expires=now+86400;await env.DB.prepare("INSERT INTO invitations(id,from_player,to_player,status,created_at,expires_at) VALUES(?,?,?,'pending',?,?)").bind(id,me.id,to,now,expires).run();return json({ok:true,id,status:"pending",expiresAt:expires},201)}catch(e){if(String(e.message||"").includes("UNIQUE"))return json({error:"دعوت تکراری است."},409);return json({error:e.message||"ارسال دعوت انجام نشد."},503)}}
if(m==="GET"&&p==="/api/friendly/invitations"){try{const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);const now=Math.floor(Date.now()/1000);await env.DB.prepare("UPDATE invitations SET status='expired' WHERE status='pending' AND expires_at<=? AND (from_player=? OR to_player=?)").bind(now,me.id,me.id).run();const {results=[]}=await env.DB.prepare("SELECT i.id,i.status,i.created_at,i.expires_at,i.responded_at,i.match_id,CASE WHEN i.from_player=? THEN 'sent' ELSE 'received' END AS direction,CASE WHEN i.from_player=? THEN t.id ELSE f.id END AS other_id,CASE WHEN i.from_player=? THEN t.display_name ELSE f.display_name END AS other_name,CASE WHEN i.from_player=? THEN t.grade ELSE f.grade END AS other_grade FROM invitations i JOIN players f ON f.id=i.from_player JOIN players t ON t.id=i.to_player WHERE i.from_player=? OR i.to_player=? ORDER BY i.created_at DESC LIMIT 60").bind(me.id,me.id,me.id,me.id,me.id,me.id).all();return json({invitations:results})}catch(e){return json({error:e.message||"دعوت‌ها دریافت نشدند."},503)}}
const invitePrefix="/api/friendly/invitations/",inviteSuffix="/respond",inviteId=p.startsWith(invitePrefix)&&p.endsWith(inviteSuffix)?p.slice(invitePrefix.length,-inviteSuffix.length):"";if(m==="POST"&&inviteId){if(!/^[0-9a-f-]{36}$/i.test(inviteId))return json({error:"شناسهٔ دعوت معتبر نیست."},400);if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);try{const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);const b=await readBody(request),action=String(b.action||"");if(!["accept","reject"].includes(action))return json({error:"پاسخ دعوت معتبر نیست."},400);const now=Math.floor(Date.now()/1000),newMatchId=action==="accept"?crypto.randomUUID():null;const statements=[env.DB.prepare("UPDATE invitations SET status=?,responded_at=?,match_id=? WHERE id=? AND to_player=? AND status='pending' AND expires_at>? AND EXISTS (SELECT 1 FROM players f WHERE f.id=invitations.from_player AND f.grade=?) AND EXISTS (SELECT 1 FROM players t WHERE t.id=invitations.to_player AND t.grade=?)").bind(action==="accept"?"accepted":"rejected",now,newMatchId,inviteId,me.id,now,me.grade,me.grade)];if(action==="accept")statements.push(env.DB.prepare("INSERT INTO matches(id,mode,status,grade,player_a,player_b,created_at) SELECT ?, 'friendly','waiting',fp.grade,i.from_player,i.to_player,? FROM invitations i JOIN players fp ON fp.id=i.from_player WHERE i.id=? AND i.status='accepted' AND i.match_id=?").bind(newMatchId,now,inviteId,newMatchId));await env.DB.batch(statements);const row=await env.DB.prepare("SELECT id,status,match_id FROM invitations WHERE id=? AND to_player=?").bind(inviteId,me.id).first();if(!row)return json({error:"دعوت پیدا نشد."},404);if(row.status!==(action==="accept"?"accepted":"rejected"))return json({error:"این دعوت منقضی شده یا قبلاً پاسخ داده شده است."},409);if(action==="accept"&&!row.match_id)return json({error:"ساخت مسابقه کامل نشد؛ دوباره تلاش کن."},503);return json({ok:true,status:row.status,matchId:row.match_id})}catch(e){return json({error:e.message||"ثبت پاسخ دعوت انجام نشد."},503)}}
const matchPrefix="/api/matches/",matchPathId=p.startsWith(matchPrefix)?p.slice(matchPrefix.length):"";if(m==="GET"&&matchPathId){if(!/^[0-9a-f-]{36}$/i.test(matchPathId))return json({error:"شناسهٔ مسابقه معتبر نیست."},400);try{const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);const row=await env.DB.prepare("SELECT m.id,m.mode,m.status,m.grade,m.player_a,m.player_b,m.created_at,m.started_at,m.deadline_at,m.finished_at,m.curriculum_through,a.display_name AS player_a_name,b.display_name AS player_b_name FROM matches m JOIN players a ON a.id=m.player_a JOIN players b ON b.id=m.player_b WHERE m.id=? AND (m.player_a=? OR m.player_b=?)").bind(matchPathId,me.id,me.id).first();return row?json({match:row}):json({error:"مسابقه پیدا نشد."},404)}catch(e){return json({error:e.message||"اطلاعات مسابقه دریافت نشد."},503)}}

if(m==="GET"&&p==="/api/games"){const {results=[]}=await env.DB.prepare("SELECT id,name,creator,grade,url,created_at FROM games ORDER BY created_at DESC").all();return json({games:results})}

// Teacher-controlled curriculum activation. The teacher controls one shared cursor per grade.
const lessonCounts={"7":17,"8":10,"9":10};
if(m==="GET"&&p==="/api/curriculum/status"){
 try{
  const me=await getGuestPlayer(request,env);if(!me)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
  const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
  const row=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(me.grade,settings?.academic_year||"1405-1406").first();
  const grade=Number(me.grade),reviewGrades=Array.from({length:grade-7},(_,i)=>String(grade-1-i));
  return json({ok:true,grade:me.grade,academicYear:settings?.academic_year||"1405-1406",currentGrade:{grade:me.grade,totalLessons:lessonCounts[me.grade],activatedThrough:Number(row?.activated_through||0)},reviewGrades:reviewGrades.map(g=>({grade:g,totalLessons:lessonCounts[g],availableFromStart:true}))});
 }catch(e){return json({error:e.message||"وضعیت درس‌ها دریافت نشد."},503)}
}

const questionSectionValues=["vocab_translation","grammar"];
const questionLessonCounts={"7":17,"8":10,"9":10};
function validateQuestion(b){
 const grade=String(b.grade||""),lesson=Number(b.lessonNo),section=String(b.section||"");
 const prompt=String(b.prompt||"").trim(),options=Array.isArray(b.options)?b.options.map(x=>String(x).trim()):[];
 const correctIndex=Number(b.correctIndex);
 if(!questionLessonCounts[grade]||!Number.isInteger(lesson)||lesson<1||lesson>questionLessonCounts[grade])throw Error("پایه یا شمارهٔ درس معتبر نیست.");
 if(!questionSectionValues.includes(section))throw Error("بخش سؤال باید واژگان و ترجمه یا قواعد باشد.");
 if(!prompt||prompt.length>1200)throw Error("متن سؤال باید بین ۱ تا ۱۲۰۰ نویسه باشد.");
 if(options.length<2||options.length>6||options.some(x=>!x||x.length>300))throw Error("تعداد گزینه‌ها باید ۲ تا ۶ باشد و هیچ گزینه‌ای خالی یا بیش از حد طولانی نباشد.");
 if(!Number.isInteger(correctIndex)||correctIndex<0||correctIndex>=options.length)throw Error("پاسخ صحیح را از میان گزینه‌ها مشخص کنید.");
 return{grade,lesson,section,prompt,options,correctIndex};
}


if(p.startsWith("/api/challenge/")){
 const challengeMilestones=[{at:5,coins:30},{at:10,coins:50},{at:15,coins:70},{at:20,coins:90},{at:25,coins:110},{at:30,coins:130},{at:35,coins:150},{at:40,coins:170},{at:45,coins:190},{at:50,coins:220}];
 const challengeSections=["vocab_translation","grammar"];
 const challengeLessons={"7":17,"8":10,"9":10};
 const player=await getGuestPlayer(request,env);
 if(!player)return json({error:"ابتدا وارد بازی‌خانه شو."},401);
 if(m==="GET"&&p==="/api/challenge/options"){
  try{
   const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   const curriculum=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(player.grade,settings?.academic_year||"1405-1406").first();
   const through=Number(curriculum?.activated_through||0);
   const questionDB=env.QUESTION_DB||env.DB;
   const lessons=through?await questionDB.prepare("SELECT lesson_no AS lessonNo,section,COUNT(*) AS total FROM question_bank WHERE grade=? AND lesson_no BETWEEN 1 AND ? GROUP BY lesson_no,section ORDER BY lesson_no,section").bind(player.grade,through).all():{results:[]};
   const records=await env.DB.prepare("SELECT scope_key,best_record FROM challenge_records WHERE player_id=? ORDER BY scope_key").bind(player.id).all();
   const mastered=await env.DB.prepare("SELECT COUNT(*) AS total FROM challenge_question_mastery WHERE player_id=? AND is_mastered=1").bind(player.id).first();
   const coins=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM wallet_transactions WHERE player_id=?").bind(player.id).first();
   return json({ok:true,grade:player.grade,activatedThrough:through,lessons:lessons.results||[],records:records.results||[],masteredCount:Number(mastered?.total||0),coins:Number(coins?.total||0),milestones:challengeMilestones});
  }catch(e){return json({error:e.message||"دریافت تنظیمات چالش ممکن نشد."},503)}
 }
 if(m==="POST"&&p==="/api/challenge/start"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const b=await readBody(request),section=String(b.section||"mixed"),mode=String(b.mode||"main"),grade=String(b.grade||player.grade);
   if(!["mixed",...challengeSections].includes(section)||!["main","review"].includes(mode))return json({error:"نوع سؤال یا حالت تمرین معتبر نیست."},400);
   const allowedGrades=Array.from({length:Number(player.grade)-6},(_,i)=>String(Number(player.grade)-i));
   if(!allowedGrades.includes(grade))return json({error:"دسترسی به این پایه مجاز نیست."},403);
   const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   const curriculum=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(player.grade,settings?.academic_year||"1405-1406").first();
   const through=grade===player.grade?Number(curriculum?.activated_through||0):(questionLessonCounts[grade]||0);
   if(through<1)return json({error:"هنوز درسی برای این پایه فعال نشده است."},409);
   let lessons=Array.isArray(b.lessons)?[...new Set(b.lessons.map(Number))]:[];
   if(b.allLessons===true)lessons=Array.from({length:through},(_,i)=>i+1);
   if(!lessons.length||lessons.some(n=>!Number.isInteger(n)||n<1||n>through))return json({error:"درس‌های انتخاب‌شده معتبر نیستند."},400);
   const placeholders=lessons.map(()=>"?").join(",");
   let sql="SELECT q.id,q.lesson_no AS lessonNo,q.section,q.prompt,q.options_json AS optionsJson,q.correct_index AS correctIndex FROM question_bank q WHERE q.grade=? AND q.lesson_no IN ("+placeholders+")";
   const args=[grade,...lessons];
   if(section!=="mixed"){sql+=" AND q.section=?";args.push(section);}
   if(mode==="main"){sql+=" AND NOT EXISTS(SELECT 1 FROM challenge_question_mastery m WHERE m.player_id=? AND m.question_id=q.id AND m.is_mastered=1)";args.push(player.id);}
   else{sql+=" AND EXISTS(SELECT 1 FROM challenge_question_mastery m WHERE m.player_id=? AND m.question_id=q.id AND m.is_mastered=1)";args.push(player.id);}
   sql+=" ORDER BY q.lesson_no,q.section,q.id";
   const questionDB=env.QUESTION_DB||env.DB;
   const pool=await questionDB.prepare(sql).bind(...args).all();
   const available=pool.results||[];
   if(!available.length)return json({error:mode==="main"?"در این محدوده سؤال تمرین‌نشده‌ای باقی نمانده است. از بخش مرور آموخته‌ها استفاده کن.":"در محدودهٔ انتخاب‌شده سؤالی وجود ندارد."},409);
   for(let i=available.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[available[i],available[j]]=[available[j],available[i]];}
   const runId=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
   await env.DB.prepare("INSERT INTO challenge_runs(id,player_id,grade,lessons_json,section_filter,mode,status,current_streak,answered_count,lesson_counts_json,created_at,updated_at) VALUES(?,?,?,?,?,?,'active',0,0,'{}',?,?)").bind(runId,player.id,grade,JSON.stringify(lessons),section,mode,now,now).run();
   const inserts=available.map((q,i)=>env.DB.prepare("INSERT INTO challenge_run_questions(run_id,question_no,question_id,lesson_no,section,prompt,options_json,correct_index) VALUES(?,?,?,?,?,?,?,?)").bind(runId,i+1,q.id,q.lessonNo,q.section,q.prompt,q.optionsJson,q.correctIndex));
   if(inserts.length)await env.DB.batch(inserts);
   const first=available[0];
   return json({ok:true,run:{id:runId,mode,lessons,section,total:available.length,streak:0},question:{number:1,id:first.id,lessonNo:first.lessonNo,section:first.section,prompt:first.prompt,options:JSON.parse(first.optionsJson)}},201);
  }catch(e){return json({error:e.message||"شروع چالش انجام نشد."},503)}
 }
 if(m==="GET"&&p==="/api/challenge/run"){
  try{
   const runId=String(u.searchParams.get("runId")||"");
   const run=await env.DB.prepare("SELECT id,grade,lessons_json,section_filter,mode,status,current_streak,answered_count,lesson_counts_json FROM challenge_runs WHERE id=? AND player_id=?").bind(runId,player.id).first();
   if(!run)return json({error:"نوبت چالش پیدا نشد."},404);
   const next=await env.DB.prepare("SELECT question_no,question_id,lesson_no,section,prompt,options_json FROM challenge_run_questions WHERE run_id=? AND answered_at IS NULL ORDER BY question_no LIMIT 1").bind(runId).first();
   return json({ok:true,run:{id:run.id,status:run.status,mode:run.mode,lessons:JSON.parse(run.lessons_json),section:run.section_filter,streak:Number(run.current_streak||0),answered:Number(run.answered_count||0),total:Number((await env.DB.prepare("SELECT COUNT(*) AS total FROM challenge_run_questions WHERE run_id=?").bind(runId).first())?.total||0)},question:next?{number:Number(next.question_no),id:next.question_id,lessonNo:Number(next.lesson_no),section:next.section,prompt:next.prompt,options:JSON.parse(next.options_json)}:null});
  }catch(e){return json({error:e.message||"دریافت نوبت چالش انجام نشد."},503)}
 }
 if(m==="POST"&&p==="/api/challenge/answer"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const b=await readBody(request),runId=String(b.runId||""),questionNo=Number(b.questionNo),questionId=String(b.questionId||""),answerIndex=Number(b.answerIndex);
   if(!runId||!Number.isInteger(questionNo)||questionNo<1||!questionId||!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>5)return json({error:"پاسخ ارسالی معتبر نیست."},400);
   const run=await env.DB.prepare("SELECT * FROM challenge_runs WHERE id=? AND player_id=?").bind(runId,player.id).first();
   if(!run||run.status!=="active")return json({error:"این نوبت فعال نیست."},409);
   if(questionNo!==Number(run.answered_count||0)+1)return json({error:"باید به سؤال بعدی همین نوبت پاسخ بدهی."},409);
   const q=await env.DB.prepare("SELECT * FROM challenge_run_questions WHERE run_id=? AND question_no=? AND question_id=?").bind(runId,questionNo,questionId).first();
   if(!q||q.answered_at!==null&&q.answered_at!==undefined)return json({error:"این سؤال معتبر نیست یا قبلاً پاسخ داده شده است."},409);
   const opts=JSON.parse(q.options_json);
   if(answerIndex>=opts.length)return json({error:"گزینهٔ انتخاب‌شده معتبر نیست."},400);
   const now=Math.floor(Date.now()/1000),correct=answerIndex===Number(q.correct_index),newStreak=correct?Number(run.current_streak||0)+1:0;
   const update=await env.DB.prepare("UPDATE challenge_run_questions SET answer_index=?,is_correct=?,answered_at=? WHERE run_id=? AND question_no=? AND answered_at IS NULL").bind(answerIndex,correct?1:0,now,runId,questionNo).run();
   if(Number(update.meta?.changes||0)!==1)return json({error:"پاسخ این سؤال قبلاً ثبت شده است."},409);
   const lessonCounts=JSON.parse(run.lesson_counts_json||"{}");
   if(correct)lessonCounts[String(q.lesson_no)]=Number(lessonCounts[String(q.lesson_no)]||0)+1;
   const answeredCount=Number(run.answered_count||0)+1;
   const remaining=await env.DB.prepare("SELECT COUNT(*) AS total FROM challenge_run_questions WHERE run_id=? AND answered_at IS NULL").bind(runId).first();
   const exhausted=Number(remaining?.total||0)===0;
   const finished=!correct||exhausted;
   await env.DB.prepare("UPDATE challenge_runs SET current_streak=?,answered_count=?,lesson_counts_json=?,status=?,updated_at=? WHERE id=? AND status='active'").bind(newStreak,answeredCount,JSON.stringify(lessonCounts),finished?"completed":"active",now,runId).run();
   let mastery=null,paidCoins=0,recordUpdates=[];
   if(run.mode==="main"){
    if(correct){
     await env.DB.prepare("INSERT INTO challenge_question_mastery(player_id,question_id,correct_runs,last_run_id,is_mastered,updated_at) VALUES(?,?,1,?,0,?) ON CONFLICT(player_id,question_id) DO UPDATE SET correct_runs=CASE WHEN challenge_question_mastery.last_run_id=excluded.last_run_id THEN challenge_question_mastery.correct_runs ELSE challenge_question_mastery.correct_runs+1 END,last_run_id=excluded.last_run_id,is_mastered=CASE WHEN challenge_question_mastery.is_mastered=1 THEN 1 WHEN challenge_question_mastery.last_run_id=excluded.last_run_id THEN challenge_question_mastery.is_mastered WHEN challenge_question_mastery.correct_runs+1>=5 THEN 1 ELSE 0 END,updated_at=excluded.updated_at").bind(player.id,q.question_id,runId,now).run();
    }else{
     await env.DB.prepare("INSERT INTO challenge_question_mastery(player_id,question_id,correct_runs,last_run_id,is_mastered,updated_at) VALUES(?,?,0,?,0,?) ON CONFLICT(player_id,question_id) DO UPDATE SET correct_runs=0,last_run_id=excluded.last_run_id,is_mastered=0,updated_at=excluded.updated_at").bind(player.id,q.question_id,runId,now).run();
    }
   }
   if(run.mode==="main"&&correct){
    const globalBest=await env.DB.prepare("SELECT best_record FROM challenge_records WHERE player_id=? AND scope_key='global'").bind(player.id).first();
    const previousGlobal=Number(globalBest?.best_record||0);
    if(newStreak>previousGlobal){
     await env.DB.prepare("INSERT INTO challenge_records(player_id,scope_key,best_record,updated_at) VALUES(?,'global',?,?) ON CONFLICT(player_id,scope_key) DO UPDATE SET best_record=MAX(challenge_records.best_record,excluded.best_record),updated_at=excluded.updated_at").bind(player.id,newStreak,now).run();
     recordUpdates.push({scope:"global",best:newStreak});
    }
    const lessonKey="lesson:"+q.lesson_no,lessonBest=await env.DB.prepare("SELECT best_record FROM challenge_records WHERE player_id=? AND scope_key=?").bind(player.id,lessonKey).first();
    const previousLesson=Number(lessonBest?.best_record||0),lessonCurrent=Number(lessonCounts[String(q.lesson_no)]||0);
    if(lessonCurrent>previousLesson){
     await env.DB.prepare("INSERT INTO challenge_records(player_id,scope_key,best_record,updated_at) VALUES(?,?,?,?) ON CONFLICT(player_id,scope_key) DO UPDATE SET best_record=MAX(challenge_records.best_record,excluded.best_record),updated_at=excluded.updated_at").bind(player.id,lessonKey,lessonCurrent,now).run();
     recordUpdates.push({scope:lessonKey,best:lessonCurrent});
     for(const milestone of challengeMilestones){
      if(milestone.at>previousLesson&&milestone.at<=lessonCurrent){
       const key="challenge:"+player.id+":lesson:"+q.lesson_no+":"+milestone.at;
       const tx=await env.DB.prepare("INSERT INTO wallet_transactions(id,player_id,amount,reason,match_id,idempotency_key,created_at) VALUES(?,?,?,'challenge_free',NULL,?,?) ON CONFLICT(idempotency_key) DO NOTHING").bind(crypto.randomUUID(),player.id,milestone.coins,key,now).run();
       if(Number(tx.meta?.changes||0)===1)paidCoins+=milestone.coins;
      }
     }
    }
   }
   const next=correct&&!exhausted?await env.DB.prepare("SELECT question_no,question_id,lesson_no,section,prompt,options_json FROM challenge_run_questions WHERE run_id=? AND answered_at IS NULL ORDER BY question_no LIMIT 1").bind(runId).first():null;
   const wallet=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM wallet_transactions WHERE player_id=?").bind(player.id).first();
   const masteryRow=run.mode==="main"?await env.DB.prepare("SELECT correct_runs,is_mastered FROM challenge_question_mastery WHERE player_id=? AND question_id=?").bind(player.id,q.question_id).first():null;
   return json({ok:true,correct,streak:newStreak,finished,finishReason:!correct?"wrong":exhausted?"exhausted":null,paidCoins,totalCoins:Number(wallet?.total||0),mastery:masteryRow?{correctRuns:Number(masteryRow.correct_runs||0),isMastered:Number(masteryRow.is_mastered||0)===1}:null,records:recordUpdates,nextQuestion:next?{number:Number(next.question_no),id:next.question_id,lessonNo:Number(next.lesson_no),section:next.section,prompt:next.prompt,options:JSON.parse(next.options_json)}:null});
  }catch(e){return json({error:e.message||"ثبت پاسخ چالش انجام نشد."},503)}
 }
 if(m==="GET"&&p==="/api/challenge/summary"){
  try{
   const records=await env.DB.prepare("SELECT scope_key,best_record FROM challenge_records WHERE player_id=? ORDER BY scope_key").bind(player.id).all();
   const mastered=await env.DB.prepare("SELECT COUNT(*) AS total FROM challenge_question_mastery WHERE player_id=? AND is_mastered=1").bind(player.id).first();
   const coins=await env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS total FROM wallet_transactions WHERE player_id=?").bind(player.id).first();
   return json({ok:true,records:records.results||[],masteredCount:Number(mastered?.total||0),coins:Number(coins?.total||0)});
  }catch(e){return json({error:e.message||"دریافت خلاصهٔ چالش انجام نشد."},503)}
 }
 if(m==="GET"&&p==="/api/challenge/questions"){
  try{
   const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   const year=settings?.academic_year||"1405-1406";
   const progress=await env.DB.prepare("SELECT activated_through FROM curriculum_progress WHERE grade=? AND school_year=?").bind(player.grade,year).first();
   const gradeNumber=Number(player.grade),reviewGrades=Array.from({length:gradeNumber-7},(_,i)=>String(gradeNumber-1-i));
   const through=Number(progress?.activated_through||0);
   const allowed=[];
   if(through>0)allowed.push({grade:player.grade,maxLesson:through});
   for(const g of reviewGrades)allowed.push({grade:g,maxLesson:questionLessonCounts[g]|| (g==="7"?17:10)});
   if(!allowed.length)return json({ok:true,grade:player.grade,questions:[],currentThrough:through,reviewGrades});
   const clauses=allowed.map(()=>"(grade=? AND lesson_no<=?)").join(" OR ");
   const binds=allowed.flatMap(x=>[x.grade,x.maxLesson]);
   const questionDB=env.QUESTION_DB||env.DB;
   const {results=[]}=await questionDB.prepare("SELECT id,grade,lesson_no AS lessonNo,section,prompt,options_json AS optionsJson,correct_index AS correctIndex FROM question_bank WHERE "+clauses+" ORDER BY grade,lesson_no,section,created_at").bind(...binds).all();
   return json({ok:true,grade:player.grade,currentThrough:through,reviewGrades,questions:results.map(q=>({...q,options:JSON.parse(q.optionsJson)}))});
  }catch(e){return json({error:e.message||"دریافت سؤال‌های چالش ممکن نشد."},503)}
 }
 return json({error:"مسیر چالش آزاد پیدا نشد."},404);
}

if(p.startsWith("/api/teacher/question-bank")){
 if(!await authorized(request,env.SESSION_SECRET))return json({error:"ابتدا وارد مدیریت معلم شوید."},401);
 if(m==="GET"&&p==="/api/teacher/question-bank"){
  try{
   const grade=String(u.searchParams.get("grade")||"7"),lessonRaw=u.searchParams.get("lesson"),section=String(u.searchParams.get("section")||"");
   if(!questionLessonCounts[grade])return json({error:"پایه معتبر نیست."},400);
   if(section&&!questionSectionValues.includes(section))return json({error:"بخش سؤال معتبر نیست."},400);
   let sql="SELECT id,grade,lesson_no AS lessonNo,section,prompt,options_json AS optionsJson,correct_index AS correctIndex,created_at AS createdAt,updated_at AS updatedAt FROM question_bank WHERE grade=?";
   const args=[grade];
   if(lessonRaw!==null){const lesson=Number(lessonRaw);if(!Number.isInteger(lesson)||lesson<1||lesson>questionLessonCounts[grade])return json({error:"شمارهٔ درس معتبر نیست."},400);sql+=" AND lesson_no=?";args.push(lesson);}
   if(section){sql+=" AND section=?";args.push(section);}
   sql+=" ORDER BY lesson_no,CASE section WHEN 'vocab_translation' THEN 0 ELSE 1 END,created_at,id";
   const {results=[]}=await env.DB.prepare(sql).bind(...args).all();
   return json({ok:true,grade,questions:results.map(q=>({...q,options:JSON.parse(q.optionsJson)}))});
  }catch(e){return json({error:e.message||"دریافت بانک سؤال انجام نشد."},503)}
 }
 if(m==="GET"&&p==="/api/teacher/question-bank/summary"){
  try{
   const grade=String(u.searchParams.get("grade")||"7");
   if(!questionLessonCounts[grade])return json({error:"پایه معتبر نیست."},400);
   const rows=await env.DB.prepare("SELECT l.lesson_no AS lessonNo,t.section,COUNT(q.id) AS questionCount,COALESCE(s.is_complete,0) AS isComplete,s.updated_at AS updatedAt FROM (SELECT 1 AS lesson_no UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15 UNION ALL SELECT 16 UNION ALL SELECT 17) l CROSS JOIN (SELECT 'vocab_translation' AS section UNION ALL SELECT 'grammar') t LEFT JOIN question_bank q ON q.grade=? AND q.lesson_no=l.lesson_no AND q.section=t.section LEFT JOIN question_bank_lesson_status s ON s.grade=? AND s.lesson_no=l.lesson_no AND s.section=t.section WHERE l.lesson_no<=? GROUP BY l.lesson_no,t.section ORDER BY l.lesson_no,CASE t.section WHEN 'vocab_translation' THEN 0 ELSE 1 END").bind(grade,grade,questionLessonCounts[grade]).all();
   return json({ok:true,grade,sections:rows});
  }catch(e){return json({error:e.message||"خلاصهٔ بانک سؤال دریافت نشد."},503)}
 }
 if(m==="POST"&&p==="/api/teacher/question-bank"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const q=validateQuestion(await readBody(request)),id=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
   await env.DB.prepare("INSERT INTO question_bank(id,grade,lesson_no,section,prompt,options_json,correct_index,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,q.grade,q.lesson,q.section,q.prompt,JSON.stringify(q.options),q.correctIndex,now,now).run();
   return json({ok:true,id},201);
  }catch(e){return json({error:e.message||"ثبت سؤال انجام نشد."},400)}
 }
 if(m==="POST"&&p==="/api/teacher/question-bank/lesson-status"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const b=await readBody(request),grade=String(b.grade||""),lesson=Number(b.lessonNo),section=String(b.section||""),complete=b.isComplete;
   if(!questionLessonCounts[grade]||!Number.isInteger(lesson)||lesson<1||lesson>questionLessonCounts[grade]||!questionSectionValues.includes(section)||typeof complete!=="boolean")return json({error:"پایه، درس، بخش یا وضعیت تکمیل معتبر نیست."},400);
   const now=Math.floor(Date.now()/1000);
   await env.DB.prepare("INSERT INTO question_bank_lesson_status(grade,lesson_no,section,is_complete,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(grade,lesson_no,section) DO UPDATE SET is_complete=excluded.is_complete,updated_at=excluded.updated_at").bind(grade,lesson,section,complete?1:0,now).run();
   return json({ok:true,grade,lessonNo:lesson,section,isComplete:complete,updatedAt:now});
  }catch(e){return json({error:e.message||"وضعیت تکمیل ذخیره نشد."},503)}
 }
 const qMatch=p.match(/^\/api\/teacher\/question-bank\/([0-9a-f-]{36})$/i);
 if(qMatch&&(m==="PUT"||m==="DELETE")){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const id=qMatch[1];
   if(m==="DELETE"){const result=await env.DB.prepare("DELETE FROM question_bank WHERE id=?").bind(id).run();return Number(result.meta?.changes||0)?json({ok:true}):json({error:"سؤال پیدا نشد."},404);}
   const q=validateQuestion(await readBody(request)),now=Math.floor(Date.now()/1000);
   const result=await env.DB.prepare("UPDATE question_bank SET grade=?,lesson_no=?,section=?,prompt=?,options_json=?,correct_index=?,updated_at=? WHERE id=?").bind(q.grade,q.lesson,q.section,q.prompt,JSON.stringify(q.options),q.correctIndex,now,id).run();
   return Number(result.meta?.changes||0)?json({ok:true,id}):json({error:"سؤال پیدا نشد."},404);
  }catch(e){return json({error:e.message||"ویرایش سؤال انجام نشد."},400)}
 }
 return json({error:"مسیر بانک سؤال پیدا نشد."},404);
}

if(p.startsWith("/api/teacher/curriculum")){
 if(!await authorized(request,env.SESSION_SECRET))return json({error:"ابتدا وارد مدیریت معلم شوید."},401);
 if(m==="GET"&&p==="/api/teacher/curriculum"){
  try{
   const settings=await env.DB.prepare("SELECT academic_year,updated_at FROM curriculum_settings WHERE id=1").first();
   const year=settings?.academic_year||"1405-1406";
   const {results=[]}=await env.DB.prepare("SELECT grade,activated_through,updated_at FROM curriculum_progress WHERE school_year=? ORDER BY grade").bind(year).all();
   const grades=["7","8","9"].map(grade=>{const row=results.find(x=>x.grade===grade);return{grade,totalLessons:lessonCounts[grade],activatedThrough:Number(row?.activated_through||0),updatedAt:row?.updated_at||null}});
   return json({ok:true,academicYear:year,grades});
  }catch(e){return json({error:e.message||"وضعیت برنامهٔ درسی دریافت نشد."},503)}
 }
 if(m==="POST"&&p==="/api/teacher/curriculum/progress"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const b=await readBody(request),grade=String(b.grade||""),through=Number(b.activatedThrough);
   if(!lessonCounts[grade]||!Number.isInteger(through)||through<0||through>lessonCounts[grade])return json({error:"پایه یا شمارهٔ درس معتبر نیست."},400);
   const settings=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   const year=settings?.academic_year||"1405-1406",now=Math.floor(Date.now()/1000);
   await env.DB.prepare("INSERT INTO curriculum_progress(grade,school_year,activated_through,updated_at) VALUES(?,?,?,?) ON CONFLICT(grade) DO UPDATE SET school_year=excluded.school_year,activated_through=excluded.activated_through,updated_at=excluded.updated_at").bind(grade,year,through,now).run();
   return json({ok:true,grade,academicYear:year,activatedThrough:through,totalLessons:lessonCounts[grade]});
  }catch(e){return json({error:e.message||"ذخیرهٔ پیشرفت درس‌ها انجام نشد."},503)}
 }
 if(m==="POST"&&p==="/api/teacher/curriculum/new-year"){
  if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);
  try{
   const b=await readBody(request),year=String(b.academicYear||"").trim();
   if(!/^[0-9]{4}-[0-9]{4}$/.test(year))return json({error:"سال تحصیلی را با قالبی مانند ۱۴۰۶-۱۴۰۷ و به رقم انگلیسی وارد کنید."},400);
   const old=await env.DB.prepare("SELECT academic_year FROM curriculum_settings WHERE id=1").first();
   if(old?.academic_year===year)return json({error:"این سال تحصیلی از قبل فعال است."},409);
   const now=Math.floor(Date.now()/1000);
   await env.DB.batch([
    env.DB.prepare("INSERT INTO curriculum_settings(id,academic_year,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET academic_year=excluded.academic_year,updated_at=excluded.updated_at").bind(year,now),
    ...["7","8","9"].map(grade=>env.DB.prepare("INSERT INTO curriculum_progress(grade,school_year,activated_through,updated_at) VALUES(?,?,0,?) ON CONFLICT(grade) DO UPDATE SET school_year=excluded.school_year,activated_through=0,updated_at=excluded.updated_at").bind(grade,year,now))
   ]);
   return json({ok:true,academicYear:year,resetGrades:["7","8","9"],historyPreserved:true});
  }catch(e){return json({error:e.message||"شروع سال تحصیلی جدید انجام نشد."},503)}
 }
 return json({error:"مسیر مدیریت برنامهٔ درسی پیدا نشد."},404);
}

if(m==="POST"&&p==="/api/login"){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);if(!env.ADMIN_PASSWORD||!env.SESSION_SECRET)return json({error:"تنظیمات مدیر هنوز کامل نشده است."},503);const b=await readBody(request);if(typeof b.password!=="string"||b.password.length>256)return json({error:"رمز نادرست است."},401);const a=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(b.password))),z=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.ADMIN_PASSWORD)));let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^z[i];if(diff)return json({error:"رمز نادرست است."},401);return json({ok:true},200,{"set-cookie":cookie(await issue(env.SESSION_SECRET),SESSION_SECONDS)})}
if(m==="POST"&&p==="/api/logout")return json({ok:true},200,{"set-cookie":cookie("",0)});
if(["POST","PUT","DELETE"].includes(m)&&p.startsWith("/api/games")){if(!originOK(request))return json({error:"درخواست نامعتبر است."},403);if(!await authorized(request,env.SESSION_SECRET))return json({error:"ابتدا وارد مدیریت شوید."},401);
if(p==="/api/games"&&m==="POST"){const g=clean(await readBody(request)),id=crypto.randomUUID();await env.DB.prepare("INSERT INTO games(id,name,creator,grade,url) VALUES(?,?,?,?,?)").bind(id,g.name,g.creator,g.grade,g.url).run();return json({ok:true,id},201)}
const match=p.match(/^\/api\/games\/([0-9a-f-]{36})$/i);if(!match)return json({error:"مسیر درخواست پیدا نشد."},404);const id=match[1];if(m==="DELETE"){await env.DB.prepare("DELETE FROM games WHERE id=?").bind(id).run();return json({ok:true})}const g=clean(await readBody(request));await env.DB.prepare("UPDATE games SET name=?,creator=?,grade=?,url=? WHERE id=?").bind(g.name,g.creator,g.grade,g.url,id).run();return json({ok:true})}
return json({error:"مسیر پیدا نشد."},404)}
return env.ASSETS.fetch(request)}};