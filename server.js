const http=require('node:http'), fs=require('node:fs'), crypto=require('node:crypto');
const rooms=new Map();const token=()=>crypto.randomBytes(18).toString('hex');
const colors=['red','blue','black','gold'];const next=n=>n===13?1:n+1;
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function start(r){let deck=[];for(let c of colors)for(let n=1;n<=13;n++)for(let k=0;k<2;k++)deck.push({id:`${c}-${n}-${k}`,c,n});for(let k=0;k<2;k++)deck.push({id:'false-'+k,c:'false',n:0});shuffle(deck);let ix=deck.findIndex(t=>t.c!=='false');r.ind=deck.splice(ix,1)[0];r.joker={c:r.ind.c,n:next(r.ind.n)};r.deck=deck;r.players.forEach((p,i)=>{p.hand=deck.splice(0,i===0?15:14);p.discards=[]});r.turn=0;r.phase='discard';r.status='playing';r.winner=null;}
function face(t,j){if(t.c==='false')return {...t,c:j.c,n:j.n};return t}
function isWild(t,j){return t.c===j.c&&t.n===j.n}
function validGroup(ts,j){let wild=ts.filter(t=>isWild(t,j)).length, a=ts.filter(t=>!isWild(t,j)).map(t=>face(t,j)),len=ts.length;if(len>=3&&len<=4&&a.every(t=>t.n===a[0]?.n)&&new Set(a.map(t=>t.c)).size===a.length)return true;if(len<3||len>13||!a.every(t=>t.c===a[0]?.c)||new Set(a.map(t=>t.n)).size!==a.length)return false;for(let s=1;s+len-1<=14;s++){if(s===1&&s+len-1===14)continue;let seq=Array.from({length:len},(_,i)=>s+i===14?1:s+i);if(a.every(t=>seq.includes(t.n))&&len-a.length===wild)return true}return false}
function validWin(hand,j){if(hand.length!==14)return false;let pairs=new Map(),w=0;for(let t of hand){if(isWild(t,j)){w++;continue}let f=face(t,j),k=f.c+f.n;pairs.set(k,(pairs.get(k)||0)+1)}if([...pairs.values()].filter(n=>n%2).length<=w)return true;let memo=new Map();function solve(mask){if(!mask)return true;if(memo.has(mask))return memo.get(mask);let bit=mask&-mask;for(let sub=mask;sub;sub=(sub-1)&mask){if(!(sub&bit))continue;let group=[];for(let i=0;i<14;i++)if(sub&(1<<i))group.push(hand[i]);if(group.length>=3&&validGroup(group,j)&&solve(mask^sub)){memo.set(mask,true);return true}}memo.set(mask,false);return false}return solve((1<<14)-1)}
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
function finishTile(hand,j){
 if(hand.length!==15)return null;
 // Yasal grupları bir kez hesaplayıp tüm olası bitiş taşları için kullan.
 const groups=Array.from({length:15},()=>[]),full=(1<<15)-1;
 for(let m=1;m<=full;m++){
  let a=[],x=m;while(x){const b=x&-x;a.push(hand[31-Math.clz32(b)]);x^=b;}
  if(a.length>=3&&validGroup(a,j)){const first=31-Math.clz32(m&-m);groups[first].push(m);}
 }
 const memo=new Map();function solve(m){if(!m)return true;if(memo.has(m))return memo.get(m);let ok=groups[31-Math.clz32(m&-m)].some(g=>(g&m)===g&&solve(m^g));memo.set(m,ok);return ok;}
 for(let k=0;k<15;k++){const a=hand.filter((_,i)=>i!==k);let pairs=new Map(),w=0;for(const t of a){if(isWild(t,j)){w++;continue;}const f=face(t,j),key=f.c+f.n;pairs.set(key,(pairs.get(key)||0)+1);}if([...pairs.values()].filter(n=>n%2).length<=w||solve(full^(1<<k)))return hand[k];}
 return null;
}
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
function view(r,t){let me=r.players.findIndex(p=>!p.bot&&p.token===t),host=me===0;let admission=t&&r.pending.some(p=>p.token===t)?'pending':t&&me<0?'rejected':null;return {id:r.id,me,host,admission,status:r.status,turn:r.turn,phase:r.phase,ind:r.ind,joker:r.joker,remaining:r.deck?.length||0,winner:r.winner,players:r.players.map(p=>({id:p.id,name:p.name,bot:!!p.bot,score:p.score,count:p.hand?.length||0,discard:p.discards?.at(-1)||null})),requests:host?r.pending.map(p=>({id:p.id,name:p.name})):[],hand:me>=0&&['playing','paused','ended'].includes(r.status)?r.players[me].hand||[]:[]}}
// Yayın ekranı: sadece açık bilgiler, oyuncu anahtarı kabul edilmez.
function liveView(r,viewer){
 const now=Date.now();r.viewers??=new Map();
 for(const [id,seen] of r.viewers)if(now-seen>15000)r.viewers.delete(id);
 if(r.status!=='closed'&&/^[a-zA-Z0-9-]{16,64}$/.test(viewer||'')&&(r.viewers.has(viewer)||r.viewers.size<2000))r.viewers.set(viewer,now);
 if(r.status==='closed')r.viewers.clear();
 const pub=t=>t?{c:t.c,n:t.n}:null;
 return {id:r.id,status:r.status,turn:r.turn,phase:r.phase,ind:pub(r.ind),joker:pub(r.joker),remaining:r.deck?.length||0,winner:r.winner,viewers:r.viewers.size,players:r.players.map(p=>({name:p.name,bot:!!p.bot,score:p.score,count:p.hand?.length||0,discard:pub(p.discards?.at(-1))}))};
}
function fail(msg){throw Error(msg)}
async function body(req){let s='';for await(let c of req){s+=c;if(s.length>10000)fail('İstek çok büyük')}return JSON.parse(s||'{}')}
const server=http.createServer(async(req,res)=>{const send=(obj,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};try{let u=new URL(req.url,'http://localhost');if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/index.html'))}if(u.pathname==='/live'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(fs.readFileSync(__dirname+'/live.html'))}if(u.pathname==='/api/live'){let r=rooms.get((u.searchParams.get('room')||'').toUpperCase());if(!r)fail('Masa bulunamadı');return send(liveView(r,u.searchParams.get('viewer')))}if(u.pathname==='/api/state'){let r=rooms.get(u.searchParams.get('room'));if(!r)fail('Masa bulunamadı');return send(view(r,u.searchParams.get('token')))}if(req.method!=='POST'||u.pathname!=='/api/action')return send({error:'Bulunamadı'},404);let b=await body(req),name=String(b.name||'').trim().slice(0,24),r=rooms.get(String(b.room||'').toUpperCase());if(b.action==='create'){if(!name)fail('İsim gir');let id;do{id=crypto.randomBytes(3).toString('hex').toUpperCase()}while(rooms.has(id));let p={id:token(),name,token:token(),score:0};r={id,pin:String(b.pin||'').slice(0,32),players:[p],pending:[],status:'waiting'};rooms.set(id,r);return send({room:id,token:p.token})}if(!r)fail('Masa bulunamadı');if(b.action==='join'){if(r.status!=='waiting'||r.players.length>=4)fail('Masa dolu veya oyun başladı');if(r.pin!==String(b.pin||''))fail('Masa şifresi yanlış');if(!name)fail('İsim gir');if(r.pending.length>=12)fail('Bekleme listesi dolu');let p={id:token(),name,token:token(),score:0};r.pending.push(p);return send({room:r.id,token:p.token})}let i=r.players.findIndex(p=>!p.bot&&p.token===b.token),p=r.players[i];if(i<0)fail('Sadece oyuncular işlem yapabilir');
if(['approve','reject','kick','pause','resume','stop','reopen','close'].includes(b.action)){
 if(i!==0)fail('Bu işlem sadece masa sahibine açık');
 if(r.status==='closed')fail('Masa kapalı');
 if(b.action==='approve'||b.action==='reject'){
  if(r.status!=='waiting')fail('Önce bekleme salonuna dön');let k=r.pending.findIndex(q=>q.id===b.target);if(k<0)fail('İstek bulunamadı');
  if(b.action==='approve'){if(r.players.length>=4)fail('Masa dolu');r.players.push(r.pending.splice(k,1)[0]);}else r.pending.splice(k,1);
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
