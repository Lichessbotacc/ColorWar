// Kronenkampf Welt-Server (laeuft in GitHub Actions oder auf jedem Rechner mit Node)
const http=require('http'),fs=require('fs'),path=require('path');
const admin=require('firebase-admin'),{chromium}=require('playwright');
const DB_URL='https://clash-royale-20258-default-rtdb.europe-west1.firebasedatabase.app';
const PORT=+process.env.PORT||8787,BOTS=process.env.BOT_COUNT?+process.env.BOT_COUNT:null;
const END=Date.now()+(+process.env.RUN_MIN||0)*60000||Infinity;
const HTML=path.join(__dirname,'index.html');
const sa=process.env.FIREBASE_SERVICE_ACCOUNT?JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT):require('./serviceAccount.json');
admin.initializeApp({credential:admin.credential.cert(sa),databaseURL:DB_URL});
const db=admin.database();
http.createServer((q,r)=>fs.readFile(HTML,(e,d)=>{if(e){r.writeHead(500);return r.end();}r.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});r.end(d);})).listen(PORT,'127.0.0.1');
const die=(m,e)=>{console.error(m,e||'');process.exit(1);};
process.on('uncaughtException',e=>die('uncaught',e));process.on('unhandledRejection',e=>die('unhandled',e));
const clean=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const ctx=await chromium.launchPersistentContext(fs.mkdtempSync('/tmp/kk-')||'/tmp/kk',{headless:true,args:['--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
 const page=ctx.pages()[0]||await ctx.newPage();
 page.on('pageerror',e=>console.log('[page]',e.message));page.on('crash',()=>die('crash'));page.on('close',()=>die('closed'));
 await page.goto(`http://127.0.0.1:${PORT}/?host=1&node=1`);
 await page.waitForFunction(()=>typeof globalThis.__worldExport==='function',null,{timeout:60000});
 // Welt aus Firebase laden (falls vorhanden)
 const [fs_,ps_,ms_]=await Promise.all(['world/full','world/pub','world/ms'].map(p=>db.ref(p).get()));
 const full=fs_.val(),pub=ps_.val(),ms=ms_.val();
 if(full){
  const n=await page.evaluate(a=>__loadWorld(a.full,a.ms,a.lm,a.t),{full:Array.isArray(full)?full:Object.values(full),ms:ms||{},lm:(pub&&pub.lm)||[],t:(pub&&pub.t)||0});
  console.log('Welt geladen, Bots:',n,'Pause (s):',pub?Math.round((Date.now()-pub.t)/1000):'-');
 }else if(BOTS!=null)console.log('Neue Welt, Bots:',await page.evaluate(n=>__setBotCount(n),BOTS));
 setInterval(()=>page.evaluate(()=>advance()).catch(()=>{}),1000);
 db.ref('inbox').on('child_added',async s=>{const ev=s.val();s.ref.remove().catch(()=>{});try{await page.evaluate(e=>__applyEvent(e),ev);}catch(e){console.log('event',e.message);}});
 let lastFull=0,lastMs=0,busy=false;
 async function publish(force){
  if(busy&&!force)return;busy=true;
  try{const now=Date.now(),wantMs=force||now-lastMs>5000,ex=await page.evaluate(w=>__worldExport(w),wantMs);
   await db.ref('world/pub').set(clean({t:now,bots:ex.pub,lm:ex.lm,rc:ex.rc}));
   if(wantMs){lastMs=now;await db.ref('world/ms').set(clean(ex.snaps||{}));}
   if(force||now-lastFull>60000){const f={};ex.full.forEach((s,i)=>{f[i]=s;});await db.ref('world/full').set(f);lastFull=now;}
  }catch(e){console.log('sync',e.message);}busy=false;
 }
 setInterval(()=>{if(Date.now()>=END){publish(true).then(()=>{console.log('Laufzeit zu Ende, naechster Lauf uebernimmt');process.exit(0);});}else publish(false);},3000);
 console.log('Server laeuft.');
})().catch(e=>die('start failed',e));
