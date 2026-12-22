const {chromium,firefox,webkit}=require('playwright'),{AxeBuilder}=require('@axe-core/playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const live=process.argv[2]==='live', root=path.resolve(__dirname,'../../web');
const mime={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',json:'application/json',webp:'image/webp',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'};
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname;
 if(['/privacy','/terms','/support','/subscriptions-refunds'].includes(name))name+='.html';
 if(name.endsWith('/'))name+='index.html';
 const file=path.resolve(root,'.'+name);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}
 res.setHeader('content-type',mime[file.split('.').pop()]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
async function check(engine,origin){
 const b=await ({chromium,webkit,firefox}[engine]).launch();
 try{
 const ctx=await b.newContext(),p=await ctx.newPage();
 p.setDefaultTimeout(12500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
 const groups=['gaming','education','publishing','careers','clothing','mobcorp','involved','partnerships','development','tools','guides','gta-hub','community','arc-raiders','about'];
 for(const page of (engine==='chromium'?groups:['involved','education'])){
  await p.goto(origin+'/'+page+'/',{waitUntil:'load',timeout:45000});
  await p.waitForSelector('h1');
  if(page==='involved')await p.waitForSelector('#portal form');
  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:850});
   const bad=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...Array.from(document.images).filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src)]);
   if(bad.length>1||bad[0])errors.push([page,width,bad]);
   if(engine==='chromium'&&[390,1440].includes(width)&&groups.indexOf(page)<8)await p.screenshot({path:(live?'prod-':'new-')+page+width+'.png'});
  }
  if(engine==='chromium'&&groups.indexOf(page)<8){
   const a=await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
   if(a.violations.length)errors.push([page,a.violations.map(r=>[r.id,r.nodes[0].target])]);
  }
 }
 await p.setViewportSize({width:390,height:844});
 for(const id of ['uag','arc','gta']){
  await p.goto(origin+'/?app='+id+'#beta-signup');
  assert(await p.isChecked('[name=apps][value='+id+']'));
 }
 await p.goto(origin+'/tools/collection-ledger/');
 await p.fill('input[name=target]','Demo');await p.click('#ledger button');await p.reload();assert((await p.innerText('#entries')).includes('Demo'));
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);assert((await download.suggestedFilename()).includes('collection'));
 await p.goto(origin+'/tools/session-budget/');await p.click('#budget button');assert((await p.innerText('#result')).includes('3'));
 await p.goto(origin+'/involved/?project=education&type=education&route=2#choose');
 assert(await p.isChecked('input[value^="education:education:Colleges"]'));
 await p.goto(origin+'/involved/?project=industry&type=partner&route=8#choose');
 assert(await p.isChecked('input[value="industry:partner:Sponsorship"]'));
 await p.goto(origin+'/involved/?project=pro&type=review#choose');
 assert(await p.isChecked('input[value="pro:review"]'));
 if(!live){
  let payload;
  await p.route('**/api/beta/*',async route=>{
    const key=route.request().url().split('/').at(-1),v=route.request().postDataJSON();
    if(key==='request')payload=v;
    const data={preview:{choices:['Book review']},enter:{session:'testing'},desk:{scopes:['pro:review'],beta:['arc'],tasks:[]}}[key];
    await route.fulfill({json:{ok:true,data,message:'Request received.'}});
  });
  await p.fill('input[type=email]','test@example.org');await p.click('button[type=submit]');assert(!payload);
  await p.check('[name=adult]');await p.check('[name=consent]');await p.click('button[type=submit]');
  await p.waitForSelector('#notice:not(:empty)');assert.deepEqual(payload.scopes,['pro:review']);
  await p.goto(origin+'/education/');await p.goto(origin+'/involved/#access='+'a'.repeat(64));
  await p.check('[name=adult]');await p.check('[name=consent]');await p.click('button[type=submit]');
  await p.waitForSelector('input[name=expertise],textarea[name=expertise]');assert(!p.url().includes('access='));
 }
 console.log(engine,JSON.stringify(errors));if(errors.length)process.exitCode=1;
 }finally{await b.close()}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
 const origin=live?'https://uniteagamer.com':'http://127.0.0.1:'+server.address().port;
 for(const engine of ['chromium','firefox','webkit'])try{await check(engine,origin)}catch(e){console.error(engine,e.message);process.exitCode=1}
}finally{server.close()}})();
