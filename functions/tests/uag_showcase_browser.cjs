const { chromium,firefox,webkit }=require('playwright');
const { AxeBuilder }=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const root=path.resolve(__dirname,'../../web');
const mime={html:'text/html; charset=utf-8',webp:'image/webp',png:'image/png',jpg:'image/jpeg',svg:'image/svg+xml',ttf:'font/ttf',js:'application/javascript',css:'text/css',mp4:'video/mp4'};
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname;
 if(['/privacy','/terms','/support','/subscriptions-refunds'].includes(name))name+='.html';
 if(name.endsWith('/'))name+='index.html';
 const file=path.resolve(root,'.'+name);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}
 const stat=fs.statSync(file);
 const type=mime[file.split('.').pop()]||'application/octet-stream';
 const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0);
 const range=req.headers.range?{'Content-Range':'bytes '+start+'-'+(stat.size-1)+'/'+stat.size}:{};
 res.writeHead(req.headers.range?206:200,{'content-type':type,'Accept-Ranges':'bytes','Content-Length':stat.size-start,...range});
 fs.createReadStream(file,{start}).pipe(res);
});
const live=process.argv[2]==='live';
const prefix=live?'live':'after';
const sizes=[[1440,900],[390,844],[320,640],[640,360],[844,390],[768,1024],[1024,768],[1280,800],[1920,1080]];
async function test(engine,url){
 const b=await ({chromium,firefox,webkit}[engine]).launch();
 try {
 const ctx=await b.newContext({viewport:{width:1440,height:900}});
 const p=await ctx.newPage();
 p.setDefaultTimeout(10000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().substring(0,125))});
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
 await p.goto(url,{waitUntil:'networkidle',timeout:45000});
 console.log(engine,await p.title(),await p.evaluate(()=>({bytes:performance.getEntriesByType('resource').reduce((a,b)=>a+b.decodedBodySize,0),video:document.querySelectorAll('video').length,load:performance.getEntriesByType('navigation')[0].loadEventEnd})));
 if(engine==='chromium'){
  for(const [width,height] of sizes){
   await p.setViewportSize({width,height});
   await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.src).map(i=>{i.loading='eager';return i.decode()}))});
   if([390,1440,768,640,320,1024].includes(width))await p.screenshot({path:prefix+'-hero-'+width+'.png'});
   if([390,1440].includes(width))await p.screenshot({path:prefix+'-'+width+'.png',fullPage:true});
   const problems=await p.evaluate(()=>[...document.querySelectorAll('main,.collection,.statement,.app-tile,button,.button,.site-header,.site-footer,#beta-form')].filter(e=>e.clientWidth && (e.scrollWidth>e.clientWidth+2||e.getBoundingClientRect().right>innerWidth+1)).map(e=>e.className||e.id));
   assert.deepEqual(problems,[]);
   console.log(width,'overflow',problems,await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
   if(width===390){
    await p.click('#menu');assert(await p.isVisible('#links'));await p.click('#menu');
   }
  }
  await p.setViewportSize({width:1440,height:900});
  const axe=await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  console.log('AXE',axe.violations.map(x=>[x.id,x.nodes.length,x.nodes[0].target,x.nodes[0].failureSummary]));
  assert.equal(axe.violations.length,0);
  for(const id of ['arc','gta','uag']){
   await p.click('[data-product='+id+']');
   const max=parseInt((await p.innerText('.gallery-nav small')).split('/')[1]);
   for(let i=0;i<max;i++){
    await p.locator('.full-size img').evaluate(img=>img.decode());
    await p.keyboard.press('ArrowRight');
   }
   await p.keyboard.press('Escape');assert(!await p.isVisible('#gallery'));
   await p.click('[data-beta-app='+id+']');
   assert(await p.isChecked('[name=apps][value='+id+']'));
   await p.evaluate(()=>document.querySelector('#beta-form').reset());
  }
  console.log('Galleries and CTA OK');
 }
 await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
 await p.click('#watch');await p.waitForTimeout(800);await p.click('#play');
 for(const width of engine==='chromium'?[1440,390,640,320,768]:[1280,390]){
  await p.setViewportSize({width,height:sizes.find(([w])=>w===width)?.[1]||850});
  const issues=[];
  for(const t of [1.8,4.8,7.5,9.7,11.8,14.6,17.2,19.2,21.7,24.4,28.2]){
   await p.locator('#seek').evaluate((input,t)=>{input.value=t;input.dispatchEvent(new Event('input'))},t);
   await p.waitForTimeout(65);
   const bad=await p.evaluate(()=>{
    const parent=document.querySelector('.screen').getBoundingClientRect();
    const cta=document.querySelector('.end-action');
    const bottom=cta.hidden?parent.bottom:cta.getBoundingClientRect().top;
    return [...document.querySelectorAll('.frame:not([hidden]) :is(.visual img,.visual video,.lines)')].filter(n=>{const r=n.getBoundingClientRect();return r.left < -1||r.right>innerWidth+1||r.top<parent.top-1||r.bottom>bottom+1}).map(n=>n.tagName+' '+n.className);
   });
   if(bad.length)issues.push([t,bad]);
   if(engine==='chromium'&&[390,1440,640].includes(width)&&!live)await p.locator('.player').screenshot({path:'scene-'+width+'-'+t+'.png'});
  }
  console.log(engine,width,'frame issues',issues);assert.deepEqual(issues,[]);
 }
 await p.click('.end-action');await p.waitForTimeout(720);assert(p.url().endsWith('#beta-signup'));
 assert(await p.isVisible('#beta-email'));
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.reload({waitUntil:'load'});assert(!await p.isVisible('.player'));
 await p.click('#watch');await p.waitForTimeout(500);
 assert.equal(await p.locator('.frame:not([hidden]) .visual').evaluate(el=>el.style.transform),'none');
 await p.click('.player .close');
 console.log(engine,'console/resource errors',JSON.stringify(errors.slice(0,10)));
 if(errors.length)process.exitCode=1;
 }finally{await b.close()}
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url=live?'https://uniteagamer.com/':'http://127.0.0.1:'+server.address().port+'/';
 try{
 for(const engine of (process.argv[3]||'chromium,firefox,webkit').split(','))try{await test(engine,url)}catch(e){console.error(engine,e.message);process.exitCode=1}
 }finally{server.close()}
})();
