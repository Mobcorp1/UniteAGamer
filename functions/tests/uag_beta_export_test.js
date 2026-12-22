'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {readRegistry,parseRecord,planExport,csv,writeFiles,PREFIX,BASE,PLAY_VERSION,VALID_CONSENT}=require('../../scripts/uag_beta_export.cjs');
const now=1766000000000;
const str=stringValue=>({stringValue});
const integer=n=>({integerValue:String(n)});
const array=values=>({arrayValue:{values:values.map(str)}});
function doc(email,apps=['gta'],platforms=['android'],play=true) {
  return {name:PREFIX+crypto.createHash('sha256').update(email).digest('hex'),fields:{
    email:str(email),apps:array(apps),platforms:array(platforms),consentVersion:str(VALID_CONSENT),
    consentRequestedAt:integer(now-20000),confirmedAt:integer(now-10000),
    ...(play?{playTesterConsent:{booleanValue:true},playConsentVersion:str(PLAY_VERSION)}:{})
  }};
}
function plan(docs){return planExport({rows:docs.map(d=>parseRecord(d,now)),readTime:new Date(now).toISOString()});}
test('format is one address per CRLF line, sorted, deduplicated, no header, BOM or comma',()=>{
  assert.equal(csv(['z@example.com','a@example.com','a@example.com']),'a@example.com\r\nz@example.com\r\n');
  for (const invalid of [[],['a,b'],['a\n@example.com'],['=unsafe@example.com']]) assert.throws(()=>csv(invalid));
});
test('all selected apps, overlapping choices and Android Play permission remain distinct',()=>{
  const {files,summary}=plan([doc('all@example.com',['uag','arc','gta']),doc('ios@example.com',['gta'],['ios']),doc('old@example.com',['gta'],['android'],false),doc('web@example.com',['arc'],['web'],false)]);
  assert.equal(files.get('GTA-HUB-google-play.csv'),'all@example.com\r\n');
  assert.equal(files.get('ARC-RAIDERS-google-play.csv'),'all@example.com\r\n');
  assert.equal(files.get('UAG-google-play.csv'),'all@example.com\r\n');
  assert.equal(files.get('GTA-HUB-verified-interest.csv'),'all@example.com\r\nios@example.com\r\nold@example.com\r\n');
  assert.equal(summary.apps.gta.androidWithoutPlayConsent,1);
  assert.equal(summary.verifiedUnique,4);
  assert(!JSON.stringify(summary).includes('@example.com'));
});
test('empty registry and no Play consent never create destructive empty CSVs',()=>{
  assert.deepEqual([...plan([]).files.keys()],['EXPORT-SUMMARY.json']);
  assert(!plan([doc('beta@example.com',['gta'],[],false)]).files.has('GTA-HUB-google-play.csv'));
});
test('invalid document scope, email, choices and verification dates fail closed',()=>{
  const d=doc('valid@example.com');
  for (const change of [{...d,name:'other/'+d.name},{...d,fields:{...d.fields,email:str('other@example.com')}},{...d,fields:{...d.fields,apps:array(['gta','gta'])}},{...d,fields:{...d.fields,confirmedAt:integer(now+1)}},{...d,fields:{...d.fields,consentVersion:str('unknown')}}]) assert.throws(()=>parseRecord(change,now));
  assert.equal(parseRecord({...d,fields:{...d.fields,playConsentVersion:str('old')}},now).play,false);
});
test('formula-like addresses isolated to protected manual review, never CSV',()=>{
  const {files,summary}=plan([doc('+valid@example.com'),doc('safe@example.com')]);
  assert.equal(files.get('GTA-HUB-google-play.csv'),'safe@example.com\r\n');
  assert.equal(summary.manualReview,1);
  assert.equal(JSON.parse(files.get('MANUAL-REVIEW-DO-NOT-UPLOAD.json'))[0].email,'+valid@example.com');
});
test('large closed track lists split without dropping any address; internal limit flagged',()=>{
  const {files,summary}=plan(Array.from({length:2001},(_,i)=>doc('t'+i+'@example.com')));
  const batches=summary.apps.gta.googlePlayFiles;
  assert.equal(batches.length,2);
  assert.equal(files.get(batches[0]).trim().split('\r\n').length,2000);
  assert.equal(files.get(batches[1]).trim().split('\r\n').length,1);
  assert.equal(summary.apps.gta.internalTrack100LimitExceeded,true);
});
test('private registry only; stable snapshot, field mask, GET, bearer, no redirects; pagination',async()=>{
  let calls=0;
  const result=await readRegistry('fake-token',async(url,opts)=>{
    assert.equal(url.origin+url.pathname,BASE);
    assert.equal(opts.method,'GET');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.Authorization,'Bearer fake-token');
    assert.equal(opts.headers['X-Goog-User-Project'],'unite-a-gamer');
    assert.equal(url.searchParams.get('readTime'),new Date(now-5000).toISOString());
    assert(!url.searchParams.getAll('mask.fieldPaths').includes('unsubscribeToken'));
    if(calls++===0) return {ok:true,json:async()=>({documents:[doc('one@example.com')],nextPageToken:'two'})};
    assert.equal(url.searchParams.get('pageToken'),'two');
    return {ok:true,json:async()=>({documents:[doc('two@example.com')]})};
  },()=>now);
  assert.equal(result.rows.length,2);
});
test('permission denied, malformed response, duplicates and repeated pagination fail',async()=>{
  await assert.rejects(readRegistry('fake',async()=>({ok:false,status:403}),()=>now),/403/);
  await assert.rejects(readRegistry('fake',async()=>({ok:true,json:async()=>({documents:'invalid'})}),()=>now),/Invalid/);
  await assert.rejects(readRegistry('fake',async()=>({ok:true,json:async()=>({documents:[doc('one@example.com'),doc('one@example.com')]})}),()=>now),/Duplicate/);
  await assert.rejects(readRegistry('fake',async()=>({ok:true,json:async()=>({nextPageToken:'repeat'})}),()=>now),/pagination/);
});
test('write only to empty folder, no overwrites, no symlink redirection, rollback partial outputs',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'uag-test-export-'));
  try{
    const out=path.join(root,'out');fs.mkdirSync(out);
    assert.throws(()=>writeFiles(out,new Map([['ok.csv','x'],['../escape','y']])));
    assert.deepEqual(fs.readdirSync(out),[]);
    writeFiles(out,plan([doc('valid@example.com')]).files);
    assert.equal(fs.readFileSync(path.join(out,'GTA-HUB-google-play.csv'),'utf8'),'valid@example.com\r\n');
    assert.throws(()=>writeFiles(out,plan([]).files));
    if(process.platform!=='win32'){const redirect=path.join(root,'link');fs.symlinkSync(out,redirect);assert.throws(()=>writeFiles(redirect,plan([]).files));}
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});

test('Play export never extends consent to newly added apps without permission',()=>{
 const d=doc('scoped@example.com',['uag','gta']); d.fields.playApps=array(['uag']);
 const {files}=plan([d]); assert(files.has('UAG-google-play.csv')); assert(!files.has('GTA-HUB-google-play.csv')); assert(files.has('GTA-HUB-verified-interest.csv'));
});
