const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.cwd(),'web');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf','.mp4':'video/mp4'};
const server=http.createServer((req,res)=>{
  let url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){res.statusCode=500;return res.end();}
  let filename=path.resolve(root,'.'+url.pathname);
  if(!filename.startsWith(root+path.sep)&&filename!==root){res.statusCode=403;return res.end();}
  if(fs.existsSync(filename)&&fs.statSync(filename).isDirectory())filename=path.join(filename,'index.html');
  if(!fs.existsSync(filename)){res.statusCode=404;return res.end();}
  res.setHeader('content-type',mime[path.extname(filename)]||'application/octet-stream');
  fs.createReadStream(filename).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({args:['--no-sandbox']});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',x=>errors.push(x.message));
  for(const [width,height] of [[320,720],[390,844],[640,360],[768,1024],[1024,768],[1440,900]]){
    await page.setViewportSize({width,height});
    await page.goto(url);await page.locator('#beta-form').scrollIntoViewIfNeeded();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(overflow,false,'horizontal overflow at '+width);
    assert.equal(await page.locator('.product-status').count(),3);
    for(const x of await page.locator('.product-status').allTextContents())assert.match(x,/IN DEVELOPMENT/);
    assert(await page.locator('#beta-form').isVisible());
  }
  await page.locator('[data-beta-app="arc"]').click();
  assert(await page.locator('[name=apps][value=arc]').isChecked());
  assert(!await page.locator('[name=apps][value=gta]').isChecked());
  assert(await page.locator('#beta-all').evaluate(x=>x.indeterminate));
  await page.locator('#beta-all').check();
  assert.equal(await page.locator('[name=apps]:checked').count(),3);
  await page.locator('[name=apps][value=gta]').uncheck();
  assert(await page.locator('#beta-all').evaluate(x=>x.indeterminate));
  await page.locator('#beta-all').check();
  await page.locator('#beta-email').fill('tester@example.com');
  assert(await page.locator('#beta-play-consent').isDisabled());
  await page.locator('[name=platforms][value=android]').check();
  await page.locator('#beta-play-consent').check();
  await page.locator('[name=platforms][value=android]').uncheck();
  assert(await page.locator('#beta-play-consent').isDisabled());
  assert(!await page.locator('#beta-play-consent').isChecked());
  await page.locator('[name=platforms][value=android]').check();
  await page.locator('#beta-play-consent').check();
  await page.locator('#beta-consent').check();
  let submitted;
  await page.route('**/api/beta/signup',async route=>{
    submitted=route.request().postDataJSON();
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,message:'Check your inbox.'})});
  });
  await page.locator('#beta-submit').click();
  await page.getByText('Check your inbox.',{exact:true}).waitFor();
  assert.deepEqual(submitted,{email:'tester@example.com',apps:['uag','arc','gta'],platforms:['android'],consent:true,website:'',playTesterConsent:true,playConsentVersion:'2026-12-16-play-v1'});
  assert.equal(await page.locator('#beta-email').inputValue(),'');
  assert(!await page.locator('#beta-consent').isChecked());
  assert(await page.locator('#beta-play-consent').isDisabled());
  assert(!await page.locator('#beta-play-consent').isChecked());
  await page.locator('#beta-email').fill('tester@example.com');
  await page.locator('#beta-consent').check();
  await page.locator('#beta-submit').click();
  assert.equal(await page.locator('#beta-status').textContent(),'Choose at least one app to test.');
  await page.goto(url+'/beta-preferences.html');
  assert(!await page.locator('#preference-submit').isVisible());
  for(const action of ['confirm','unsubscribe']){
    await page.route('**/api/beta/'+action,async route=>{
      assert.deepEqual(route.request().postDataJSON(),{id:'a'.repeat(64),token:'b'.repeat(64)});
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,message:'Complete.'})});
    });
    await page.goto(url+'/beta-preferences.html#'+action+'='+'a'.repeat(64)+'.'+'b'.repeat(64));
    await page.locator('#preference-submit').click();
    await page.getByText('Complete.',{exact:true}).waitFor();
    assert(!await page.locator('#preference-submit').isVisible());
    assert(!new URL(page.url()).hash);
  }
  assert.deepEqual(errors,[]);
  await browser.close();server.close();
  console.log('PASS: 6 viewport widths, all 3 cards, checkbox selection, request data, form reset, validation, confirm/unsubscribe page and no JS exceptions.');
})().catch(error=>{console.error(error);server.close();process.exit(1);});
