const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto');
const rooms=new Map();const MAX_ROOMS=500, MAX_SEATS=1000;let roomCache=null,roomCacheAt=0;
function seatCount(){let n=0;for(const r of rooms.values())if(r.status!=='closed')n+=r.players.filter(p=>!p.bot).length+r.pending.length;return n;}
function activeSeat(id){for(const r of rooms.values())if(r.status!=='closed'){const p=[...r.players,...r.pending].find(p=>p.account===id);if(p)return {room:r.id,token:p.token};}return null;}
function reclaimRooms(){const now=Date.now();for(const [id,r] of rooms)if(r.status==='closed'||now-(r.touched||now)>24*3600000){closeRoom(r);rooms.delete(id);}}
setInterval(reclaimRooms,60000).unref();const token=()=>crypto.randomBytes(18).toString('hex');
const colors=['red','blue','black','gold'];const next=n=>n===13?1:n+1;
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function start(r){let deck=[];for(let c of colors)for(let n=1;n<=13;n++)for(let k=0;k<2;k++)deck.push({id:`${c}-${n}-${k}`,c,n});for(let k=0;k<2;k++)deck.push({id:'false-'+k,c:'false',n:0});shuffle(deck);let ix=deck.findIndex(t=>t.c!=='false');r.ind=deck.splice(ix,1)[0];r.joker={c:r.ind.c,n:next(r.ind.n)};r.deck=deck;r.players.forEach((p,i)=>{p.hand=deck.splice(0,i===0?15:14);p.discards=[]});r.turn=0;r.phase='discard';r.status='playing';r.winner=null;}
function face(t,j){if(t.c==='false')return {...t,c:j.c,n:j.n};return t}
function isWild(t,j){return t.c===j.c&&t.n===j.n}
function validGroup(ts,j){let wild=ts.filter(t=>isWild(t,j)).length, a=ts.filter(t=>!isWild(t,j)).map(t=>face(t,j)),len=ts.length;if(len>=3&&len<=4&&a.every(t=>t.n===a[0]?.n)&&new Set(a.map(t=>t.c)).size===a.length)return true;if(len<3||len>13||!a.every(t=>t.c===a[0]?.c)||new Set(a.map(t=>t.n)).size!==a.length)return false;for(let s=1;s+len-1<=14;s++){if(s===1&&s+len-1===14)continue;let seq=Array.from({length:len},(_,i)=>s+i===14?1:s+i);if(a.every(t=>seq.includes(t.n))&&len-a.length===wild)return true}return false}
function groupSolver(hand,j){
 const size=hand.length,full=(1<<size)-1, groups=Array.from({length:size},()=>[]), seen=new Set();
 let wild=0,byColor=new Map(),byNumber=new Map();
 for(let i=0;i<size;i++){let b=1<<i,t=hand[i];if(isWild(t,j)){wild|=b;continue;}t=face(t,j);byColor.set(t.c,(byColor.get(t.c)||0)|b);byNumber.set(t.n,(byNumber.get(t.n)||0)|b);}
 for(const eligible of [...byColor.values(),...byNumber.values(),0]){let mask=eligible|wild;for(let sub=mask;sub;sub=(sub-1)&mask){if(seen.has(sub))continue;seen.add(sub);let a=[],x=sub;while(x){let b=x&-x;a.push(hand[31-Math.clz32(b)]);x^=b;}if(a.length>=3&&validGroup(a,j))groups[31-Math.clz32(sub&-sub)].push(sub);}}
 const memo=new Map();function solve(m){if(!m)return true;if(memo.has(m))return memo.get(m);let ok=groups[31-Math.clz32(m&-m)].some(g=>(g&m)===g&&solve(m^g));memo.set(m,ok);return ok;}return {solve,full};
}
function pairWin(hand,j){let pairs=new Map(),w=0;for(let t of hand){if(isWild(t,j)){w++;continue;}let f=face(t,j),k=f.c+f.n;pairs.set(k,(pairs.get(k)||0)+1);}return [...pairs.values()].filter(n=>n%2).length<=w;}
function validWin(hand,j){if(hand.length!==14)return false;if(pairWin(hand,j))return true;let {solve,full}=groupSolver(hand,j);return solve(full);}
// Robotlar sadece kendi ellerini ve açıkta görünen taşları kullanır.
const BOT_DELAY=Number(process.env.BOT_DELAY_MS)||1400;
function utility(t,hand,j){
 if(isWild(t,j))return 100;
 const f=face(t,j);let value=0;
 for(const x of hand){if(x.id===t.id)continue;if(isWild(x,j)){value+=0.1;continue}const g=face(x,j);
 if(f.n===g.n&&f.c===g.c)value+=1.2;
 else if(f.n===g.n)value+=2.1;
 else if(f.c===g.c){const d=Math.min(Math.abs(f.n-g.n),13-Math.abs(f.n-g.n));if(d===1)value+=2.5;else if(d===2)value+=0.8;}}
 return value;
}
function finishTile(hand,j){if(hand.length!==15)return null;const {solve,full}=groupSolver(hand,j);for(let k=0;k<15;k++){if(pairWin(hand.filter((_,i)=>i!==k),j)||solve(full^(1<<k)))return hand[k];}return null;}
function scheduleBot(r){
 if(r.botTimer){clearTimeout(r.botTimer);r.botTimer=null;}
 if(r.status!=='playing'||!r.players[r.turn]?.bot)return;
 r.botTimer=setTimeout(()=>{r.botTimer=null;if(r.status!=='playing'||!r.players[r.turn]?.bot)return;
  const p=r.players[r.turn];
  if(r.phase==='draw'){
   const prev=r.players[(r.turn+3)%4],left=prev.discards.at(-1);
   let t;if(left&&(isWild(left,r.joker)||utility(left,p.hand,r.joker)>=3))t=prev.discards.pop();else t=r.deck.pop();
   if(!t){r.status='ended';r.winner='Berabere';return;}
   p.hand.push(t);r.phase='discard';
  }else{
   const win=finishTile(p.hand,r.joker);
   const t=win||p.hand.reduce((a,b)=>utility(a,p.hand,r.joker)<=utility(b,p.hand,r.joker)?a:b);
   p.discards.push(p.hand.splice(p.hand.findIndex(x=>x.id===t.id),1)[0]);
   if(win){p.score++;r.status='ended';r.winner=p.name;}else{r.turn=(r.turn+1)%4;r.phase='draw';}
  }
  scheduleBot(r);
 },BOT_DELAY);
}
const giftStyles={rose:['🌹','Gül','Gül gönderen eller dert görmesin!'],heart:['❤️','Kalp','Kalpten gelen güzellik, kalbine dönsün!'],lion:['🦁','Aslan','Aslan geldi, dostluk masası coştu!'],galaxy:['🌌','Galaksi','Bu gece yıldızlar senin için parlıyor!'],crown:['👑','Taç','Gecenin yıldızı, gönülden teşekkürler!']};
function clean(v,max){return String(v??'').trim().slice(0,max)}
function social(r){return r.social??={chat:[],gifts:[],seq:0,names:new Map(),rate:new Map(),seen:new Set(),scores:new Map(),muted:false};}
function addChat(r,name,message,source){let z=social(r);name=clean(name,24);message=clean(message,180);if(!name||!message)fail('İsim ve yorum gerekli');z.chat.push({id:++z.seq,name,message,source});if(z.chat.length>50)z.chat.shift();}
function addGift(r,b,source){let z=social(r),type=clean(b.type,30),name=clean(b.name,24),style=giftStyles[type]||['🎁',clean(b.giftName,40)||'Hediye','Güzel hediyen için gönülden teşekkürler!'];if(!name)fail('Gönderen adı gerekli');let count=Math.min(10000,Math.max(1,Math.floor(Number(b.count)||1)));let event={id:++z.seq,name,type,emoji:style[0],gift:style[1],message:style[2],count,source,at:Date.now()};z.gifts.push(event);if(z.gifts.length>30)z.gifts.shift();if(source==='TikTok bağlantısı'&&(z.scores.has(name)||z.scores.size<500))z.scores.set(name,(z.scores.get(name)||0)+count);return event;}
function publicSocial(r){let z=social(r);return {chat:z.chat,gifts:z.gifts,visitors:[...z.names.values()].map(x=>x.name).slice(0,100),leaders:[...z.scores].sort((a,b)=>b[1]-a[1]).slice(0,5),muted:z.muted};}
function listRooms(){let now=Date.now();if(roomCache&&now-roomCacheAt<1500)return roomCache;roomCacheAt=now;return roomCache=[...rooms.values()].filter(r=>r.status!=='closed'&&!r.pin).reverse().map(r=>({id:r.id,owner:r.players[0].name,count:r.players.filter(p=>!p.bot).length,capacity:r.capacity||4,status:r.status}));}
function bridgeAuth(req){let k=process.env.LIVE_BRIDGE_SECRET||'',got=String(req.headers.authorization||'');if(k.length<24)return false;let a=Buffer.from('Bearer '+k),b=Buffer.from(got);return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function view(r,t){let me=r.players.findIndex(p=>!p.bot&&p.token===t),host=me===0;let admission=t&&r.pending.some(p=>p.token===t)?'pending':t&&me<0?'rejected':null;return {id:r.id,capacity:r.capacity||4,me,host,admission,status:r.status,turn:r.turn,phase:r.phase,ind:r.ind,joker:r.joker,remaining:r.deck?.length||0,winner:r.winner,players:r.players.map(p=>({id:p.id,name:p.name,bot:!!p.bot,score:p.score,count:p.hand?.length||0,discard:p.discards?.at(-1)||null})),requests:host?r.pending.map(p=>({id:p.id,name:p.name})):[],hand:me>=0&&['playing','paused','ended'].includes(r.status)?r.players[me].hand||[]:[]}}
// Yayın ekranı: sadece açık bilgiler, oyuncu anahtarı kabul edilmez.
function liveView(r,viewer,name){
 const now=Date.now();r.viewers??=new Map();
 for(const [id,seen] of r.viewers)if(now-seen>15000)r.viewers.delete(id);
 if(r.status!=='closed'&&/^[a-zA-Z0-9-]{16,64}$/.test(viewer||'')&&(r.viewers.has(viewer)||r.viewers.size<2000))r.viewers.set(viewer,now);
 if(r.status==='closed')r.viewers.clear();
 const z=social(r);for(const [id,x] of z.names)if(now-x.at>15000||r.status==='closed')z.names.delete(id);for(const [id,at] of z.rate)if(now-at>60000)z.rate.delete(id);if(r.viewers.has(viewer)&&clean(name,24))z.names.set(viewer,{name:clean(name,24),at:now});
 const pub=t=>t?{c:t.c,n:t.n}:null;
 return {id:r.id,capacity:r.capacity||4,social:publicSocial(r),status:r.status,turn:r.turn,phase:r.phase,ind:pub(r.ind),joker:pub(r.joker),remaining:r.deck?.length||0,winner:r.winner,viewers:r.viewers.size,players:r.players.map(p=>({name:p.name,bot:!!p.bot,score:p.score,count:p.hand?.length||0,discard:pub(p.discards?.at(-1))}))};
}
function fail(msg){throw Error(msg)}
async function body(req){let s='';for await(let c of req){s+=c;if(s.length>10000)fail('İstek çok büyük')}return JSON.parse(s||'{}')}

// Salon kimlikleri ve yetkileri: sunucu tarafında denetlenir.
const dbPath=process.env.AUTH_DB_PATH||__dirname+'/accounts.json';
let db={users:{},sessions:{}};try{db=JSON.parse(fs.readFileSync(dbPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
function save(){fs.writeFileSync(dbPath+'.tmp',JSON.stringify(db),{mode:0o600});fs.renameSync(dbPath+'.tmp',dbPath);}
function backup(){try{if(!fs.existsSync(dbPath))return;let day=new Date().toISOString().slice(0,10),dest=dbPath+'.backup-'+day;if(!fs.existsSync(dest))fs.copyFileSync(dbPath,dest,fs.constants.COPYFILE_EXCL);let path=require('node:path'),dir=path.dirname(dbPath),prefix=path.basename(dbPath)+'.backup-';let old=fs.readdirSync(dir).filter(n=>n.startsWith(prefix)).sort().reverse().slice(7);for(const n of old)fs.unlinkSync(path.join(dir,n));}catch(e){console.error('Account backup error:',e.message);}}
setInterval(backup,3600000).unref();
const userKey=n=>clean(n,24).normalize('NFKC').toLocaleLowerCase('tr');
function findUser(id){return Object.hasOwn(db.users,id)?db.users[id]:null;}
let hashing=0;async function hashPassword(p,salt){if(hashing>=16)fail('Giriş yoğun, tekrar dene');hashing++;try{return await new Promise((resolve,reject)=>crypto.scrypt(p,salt,64,(e,b)=>e?reject(e):resolve(b.toString('hex'))));}finally{hashing--;}}
function equal(a,b){let x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function session(req){let t=(req.headers.cookie||'').match(/(?:^|;\s*)zarex_session=([a-f0-9]{36})(?:;|$)/)?.[1];let ss=t&&db.sessions[t];return ss&&ss.until>Date.now()?findUser(ss.id):null;}
function role(u){return u?.id==='__owner'?'admin':u?.role||'user';}
function banned(u){return (u?.banUntil||0)>Date.now();}
function cookie(req,res,t,age){let secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https';res.setHeader('Set-Cookie',`zarex_session=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}`);}
const authLimits=new Map();
function limitAuth(req){let now=Date.now(),ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();for(let [k,v] of authLimits)if(now-v.at>60000)authLimits.delete(k);let x=authLimits.get(ip)||{at:now,n:0};if(++x.n>12)fail('Çok fazla giriş denemesi. Bir dakika bekle.');if(authLimits.size<10000||authLimits.has(ip))authLimits.set(ip,x);else fail('Giriş yoğunluğu');}
function logout(req,res){let t=(req.headers.cookie||'').match(/(?:^|;\s*)zarex_session=([a-f0-9]{36})(?:;|$)/)?.[1];if(t)delete db.sessions[t];save();cookie(req,res,'',0);}
function publicUser(u){return {id:u.id,name:u.name,role:role(u),banUntil:u.banUntil||0,muteUntil:u.muteUntil||0};}
function closeRoom(r){r.status='closed';r.pending=[];r.players.forEach(p=>{p.hand=[];p.discards=[]});r.deck=[];r.ind=null;r.joker=null;scheduleBot(r);}
function removeUser(u){for(const r of rooms.values()){r.pending=r.pending.filter(p=>p.account!==u.id);if(r.status==='closed')continue;if(r.players[0]?.account===u.id){closeRoom(r);continue;}if(r.players.some(p=>p.account===u.id)){r.players=r.players.filter(p=>!p.bot&&p.account!==u.id);r.players.forEach(p=>{p.hand=[];p.discards=[]});r.status='waiting';r.deck=[];r.ind=null;r.joker=null;r.winner=null;r.turn=0;r.phase=null;scheduleBot(r);}}}

const server=http.createServer(async(req,res)=>{const send=(obj,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};try{let u=new URL(req.url,'http://localhost');if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/index.html'))}if(u.pathname==='/live'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(fs.readFileSync(__dirname+'/live.html'))}if(u.pathname==='/auth.js'){res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(fs.readFileSync(__dirname+'/auth.js'));}if(u.pathname==='/admin'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(fs.readFileSync(__dirname+'/admin.html'));}
if(u.pathname==='/health')return send({ok:true,version:7,rooms:[...rooms.values()].filter(r=>r.status!=='closed').length,seats:seatCount(),maxRooms:MAX_ROOMS,maxSeats:MAX_SEATS});
let actor=session(req);
if(u.pathname==='/api/auth'){
 if(req.method==='GET')return send({user:actor?publicUser(actor):null});
 if(req.method!=='POST')return send({error:'Geçersiz istek'},405);
 let b=await body(req);if(b.action==='logout'){logout(req,res);return send({ok:true});}limitAuth(req);
 let name=clean(b.name,24),id=userKey(name),pw=String(b.password||'');if(pw.length>128)fail('Şifre çok uzun');let a;
 if(b.action==='owner'){let secret=process.env.ADMIN_PASSWORD||'';if(secret.length<16||!equal(pw,secret))return send({error:'Yönetici şifresi yanlış veya ayarlanmamış'},403);a=findUser('__owner')||{id:'__owner',name:'ZAREX • Yönetici',role:'admin'};db.users.__owner=a;}
 else if(b.action==='register'){if(!/^[\p{L}\p{N}_. -]{3,24}$/u.test(name)||id.startsWith('__')||/^(zarex|admin|yönetici)/i.test(id))fail('3–24 karakter, ayrılmış yönetici isimleri kullanılamaz');if(pw.length<8)fail('Şifre en az 8 karakter');if(findUser(id))fail('Kullanıcı adı alınmış');if(Object.keys(db.users).length>=5000)fail('Hesap sınırı doldu');let salt=token();a={id,name,salt,hash:await hashPassword(pw,salt),role:'user'};if(findUser(id))fail('Kullanıcı adı alınmış');db.users[id]=a;}
 else if(b.action==='login'){a=findUser(id);if(!a?.salt||!equal(await hashPassword(pw,a.salt),a.hash))return send({error:'Kullanıcı adı veya şifre yanlış'},403);}
 else fail('Bilinmeyen işlem');if(banned(a))return send({error:'Hesabın banlı',banUntil:a.banUntil},403);for(let [k,v] of Object.entries(db.sessions))if(v.until<Date.now()||v.id===a.id)delete db.sessions[k];let t=token();db.sessions[t]={id:a.id,until:Date.now()+7*86400000};save();cookie(req,res,t,7*86400);return send({user:publicUser(a)});
}
const isBridge=u.pathname==='/api/social'&&req.method==='POST'&&bridgeAuth(req);
if(u.pathname.startsWith('/api/')&&!isBridge){if(!actor)return send({error:'Önce giriş yap'},401);if(banned(actor))return send({error:'Hesabın banlı'},403);}
if(u.pathname==='/api/admin'){
 if(!['admin','mod'].includes(role(actor)))return send({error:'Yetkin yok'},403);
 if(req.method==='GET')return send({users:Object.values(db.users).map(publicUser),rooms:[...rooms.values()].filter(r=>r.status!=='closed').map(r=>({id:r.id,owner:r.players[0]?.name,status:r.status,players:r.players.filter(p=>!p.bot).map(p=>({id:p.account,name:p.name,role:role(findUser(p.account))}))}))});
 if(req.method!=='POST')return send({error:'Geçersiz istek'},405);let b=await body(req),a=findUser(String(b.target||''));
 if(b.action==='closeRoom'){let r=rooms.get(String(b.target||''));if(!r)fail('Masa bulunamadı');if(role(actor)!=='admin'&&role(findUser(r.players[0]?.account))!=='user')return send({error:'Yönetici masası korunuyor'},403);closeRoom(r);return send({ok:true});}
 if(b.action==='kickRoom'){let r=rooms.get(String(b.room||''));if(!r||r.status==='closed'||!a||!r.players.some(p=>p.account===a.id))fail('Oyuncu bulunamadı');if(role(a)==='admin'||a.id===actor.id||(role(actor)==='mod'&&role(a)!=='user'))return send({error:'Bu hesap korunuyor'},403);if(r.players[0].account===a.id)closeRoom(r);else{r.players=r.players.filter(p=>!p.bot&&p.account!==a.id);r.players.forEach(p=>{p.hand=[];p.discards=[]});r.status='waiting';r.deck=[];r.ind=null;r.joker=null;r.winner=null;r.turn=0;r.phase=null;scheduleBot(r);}return send({ok:true});}
 if(!a||role(a)==='admin'||a.id===actor.id)return send({error:'Bu hesap korunuyor'},403);
 if(['grant','revoke'].includes(b.action)){if(role(actor)!=='admin')return send({error:'Yalnız ana yönetici yetki verebilir'},403);a.role=b.action==='grant'?'mod':'user';}
 else{if(role(actor)!=='admin'&&role(a)!=='user')return send({error:'Moderatör bu hesabı yönetemez'},403);if(b.action==='ban'||b.action==='mute'){let d=Number(b.duration);if(![5,60,1440,-1].includes(d))fail('Geçersiz süre');a[b.action+'Until']=d===-1?8640000000000000:Date.now()+d*60000;if(b.action==='ban')removeUser(a);}else if(b.action==='unban')a.banUntil=0;else if(b.action==='unmute')a.muteUntil=0;else fail('Bilinmeyen işlem');}save();return send({ok:true});
}
if(u.pathname==='/api/reconnect'&&req.method==='GET')return send(activeSeat(actor.id)||{});if(u.pathname==='/api/rooms'&&req.method==='GET')return send(listRooms());if(u.pathname==='/api/social'&&req.method==='POST'){let b=await body(req),r=rooms.get(clean(b.room,6).toUpperCase());if(!r||r.status==='closed')fail('Masa kapalı veya bulunamadı');let z=social(r);if(isBridge&&b.action!=='bridge')return send({error:'Geçersiz köprü işlemi'},403);if(b.action==='bridge'){if(!bridgeAuth(req))return send({error:'Yetkisiz bağlantı'},403);let id=clean(b.eventId,100);if(!id)fail('Olay kimliği gerekli');if(z.seen.has(id))return send({ok:true,duplicate:true});if(b.kind==='chat')addChat(r,b.name,b.message,'TikTok bağlantısı');else if(b.kind==='gift')addGift(r,b,'TikTok bağlantısı');else fail('Bilinmeyen olay');z.seen.add(id);if(z.seen.size>2000)z.seen.delete(z.seen.values().next().value);return send({ok:true});}if(b.action==='chat'){if(!actor||banned(actor)||actor.muteUntil>Date.now())fail('Yorum yazma yetkin kapalı');let v=clean(b.viewer,64),now=Date.now();if(!r.viewers?.has(v)||now-r.viewers.get(v)>15000)fail('Önce yayın ekranına bağlan');if(z.muted)fail('Yorumlar kapalı');if(now-(z.rate.get(v)||0)<2000)fail('Biraz yavaş yaz');z.rate.set(v,now);addChat(r,actor.name,b.message,'Okey');return send({ok:true});}if(!actor||!b.token||r.players[0].token!==b.token||r.players[0].account!==actor.id)return send({error:'Sadece masa sahibi'},403);if(b.action==='testGift')addGift(r,b,'TEST');else if(b.action==='clearChat')z.chat=[];else if(b.action==='toggleChat')z.muted=!z.muted;else fail('Bilinmeyen işlem');return send({ok:true});}if(u.pathname==='/api/live'){let r=rooms.get((u.searchParams.get('room')||'').toUpperCase());if(!r)fail('Masa bulunamadı');return send(liveView(r,u.searchParams.get('viewer'),actor.name))}if(u.pathname==='/api/state'){let r=rooms.get(u.searchParams.get('room'));if(!r)fail('Masa bulunamadı');let t=u.searchParams.get('token');if(![...r.players,...r.pending].some(p=>p.account===actor.id&&p.token===t))return send({error:'Oyuncu oturumu geçersiz'},403);r.touched=Date.now();return send(view(r,t))}if(req.method!=='POST'||u.pathname!=='/api/action')return send({error:'Bulunamadı'},404);let b=await body(req),name=actor.name,r=rooms.get(String(b.room||'').toUpperCase());if(b.action==='create'){if(!name)fail('İsim gir');if(activeSeat(actor.id))fail('Zaten bir masadasın. Mevcut masana dön.');reclaimRooms();if(rooms.size>=MAX_ROOMS||seatCount()>=MAX_SEATS)fail('Salon dolu');let id;do{id=crypto.randomBytes(3).toString('hex').toUpperCase()}while(rooms.has(id));let p={id:token(),name,account:actor.id,token:token(),score:0};r={id,capacity:Number(b.capacity)===2?2:4,pin:String(b.pin||'').slice(0,32),players:[p],pending:[],status:'waiting',touched:Date.now()};rooms.set(id,r);return send({room:id,token:p.token})}if(!r)fail('Masa bulunamadı');if(b.action==='join'){if(activeSeat(actor.id))fail('Zaten bir masadasın. Mevcut masana dön.');if(seatCount()>=MAX_SEATS)fail('Salon dolu');if([...r.players,...r.pending].some(p=>p.account===actor.id))fail('Bu hesap zaten masada');if(r.status!=='waiting'||r.players.length>=(r.capacity||4))fail('Masa dolu veya oyun başladı');if(r.pin!==String(b.pin||''))fail('Masa şifresi yanlış');if(!name)fail('İsim gir');if(r.pending.length>=12)fail('Bekleme listesi dolu');let p={id:token(),name,account:actor.id,token:token(),score:0};r.pending.push(p);return send({room:r.id,token:p.token})}if(b.action==='leave'){let match=[...r.players,...r.pending].some(p=>p.token===b.token&&p.account===actor.id);if(!match)fail('Oyuncu bulunamadı');if(r.players[0]?.account===actor.id)closeRoom(r);else{r.pending=r.pending.filter(p=>p.account!==actor.id);if(r.players.some(p=>p.account===actor.id)){r.players=r.players.filter(p=>!p.bot&&p.account!==actor.id);r.players.forEach(p=>{p.hand=[];p.discards=[]});r.status='waiting';r.deck=[];r.ind=null;r.joker=null;r.winner=null;r.turn=0;r.phase=null;scheduleBot(r);}}return send({ok:true});}r.touched=Date.now();let i=r.players.findIndex(p=>!p.bot&&p.token===b.token&&p.account===actor.id),p=r.players[i];if(i<0)fail('Sadece oyuncular işlem yapabilir');
if(['approve','reject','kick','pause','resume','stop','reopen','close'].includes(b.action)){
 if(i!==0)fail('Bu işlem sadece masa sahibine açık');
 if(r.status==='closed')fail('Masa kapalı');
 if(b.action==='approve'||b.action==='reject'){
  if(r.status!=='waiting')fail('Önce bekleme salonuna dön');let k=r.pending.findIndex(q=>q.id===b.target);if(k<0)fail('İstek bulunamadı');
  if(b.action==='approve'){if(r.players.length>=(r.capacity||4))fail('Masa dolu');r.players.push(r.pending.splice(k,1)[0]);}else r.pending.splice(k,1);
 }else if(b.action==='kick'){
  if(r.status!=='waiting')fail('Oyuncuyu çıkarmak için önce bekleme salonuna dön');let k=r.players.findIndex(q=>q.id===b.target);if(k<=0)fail('Oyuncu bulunamadı');r.players.splice(k,1);
 }else if(b.action==='pause'){if(r.status!=='playing')fail('Oyun başlamadı');r.status='paused';}
 else if(b.action==='resume'){if(r.status!=='paused')fail('Oyun duraklatılmadı');r.status='playing';}
 else if(b.action==='stop'){if(!['playing','paused'].includes(r.status))fail('Aktif oyun yok');r.status='ended';r.winner='Masa sahibi oyunu bitirdi';}
 else if(b.action==='reopen'){if(r.status!=='ended')fail('Önce oyunu bitir');r.players=r.players.filter(q=>!q.bot);r.players.forEach(q=>{q.hand=[];q.discards=[]});r.status='waiting';r.deck=[];r.ind=null;r.joker=null;r.winner=null;r.turn=0;r.phase=null;}
 else if(b.action==='close'){r.status='closed';r.pending=[];r.players.forEach(q=>{q.hand=[];q.discards=[]});r.deck=[];r.ind=null;r.joker=null;}
 scheduleBot(r);return send(view(r,b.token));
}
if(b.action==='start'){if(i!==0||r.players.filter(p=>!p.bot).length<2||r.status!=='waiting')fail('En az iki oyuncu ve masa sahibi gerekli');if(r.players.length<4&&!b.bots)fail('Eksik koltuklar için robotlarla başlat');while(r.players.length<4){r.players.push({name:'Robot '+(r.players.filter(p=>p.bot).length+1),id:token(),bot:true,score:0})}start(r);scheduleBot(r);return send(view(r,b.token))}if(r.status!=='playing'||r.turn!==i)fail('Sıra sende değil');if(b.action==='draw'){if(r.phase!=='draw')fail('Zaten taşın var');let t;if(b.source==='left'){let prev=r.players[(i+3)%4];t=prev.discards.pop();if(!t)fail('Önceki oyuncunun attığı taş yok')}else{t=r.deck.pop();if(!t){r.status='ended';r.winner='Berabere';return send(view(r,b.token))}}p.hand.push(t);r.phase='discard'}else if(b.action==='discard'||b.action==='win'){if(r.phase!=='discard')fail('Önce taş çek');let k=p.hand.findIndex(t=>t.id===b.tile);if(k<0)fail('Taş seç');if(b.action==='win'&&!validWin(p.hand.filter((_,idx)=>idx!==k),r.joker))fail('El henüz geçerli bir bitiş değil');p.discards.push(p.hand.splice(k,1)[0]);if(b.action==='win'){p.score++;r.status='ended';r.winner=p.name}else{r.turn=(i+1)%4;r.phase='draw'}}else fail('Bilinmeyen işlem');scheduleBot(r);send(view(r,b.token))}catch(e){send({error:e.message},400)}});server.listen(process.env.PORT||3000,'0.0.0.0');
