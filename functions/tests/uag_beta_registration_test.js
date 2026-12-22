'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {COLLECTIONS,hash,registrationService,parseSignup,buildHandler,cleanExpired} = require('../uag_beta_registration');

class MemoryDb {
  constructor() {this.data=new Map();}
  collection(name) {
    const db=this;
    return {
      doc(id) {
        const key=name+'/'+id;
        const ref={id,key};
        ref.get=()=>Promise.resolve(db.snapshot(ref));
        return ref;
      },
      where(field,op,value) {
        return {limit(max) {return {get:async()=>({docs:[...db.data.keys()].filter(key=>key.startsWith(name+'/')&&db.data.get(key)[field]<=value).slice(0,max).map(key=>db.snapshot({key,id:key.split('/').pop()}))})};}};
      },
    };
  }
  snapshot(ref) {
    return {ref,exists:this.data.has(ref.key),data:()=>this.data.has(ref.key)?structuredClone(this.data.get(ref.key)):undefined};
  }
  async runTransaction(fn) {
    const writes=[];
    const result=await fn({
      get:async ref=>this.snapshot(ref),
      set:(ref,value)=>writes.push(()=>this.data.set(ref.key,structuredClone(value))),
      delete:ref=>writes.push(()=>this.data.delete(ref.key))
    });
    writes.forEach(write=>write());return result;
  }
}
const req={email:'  Tester@Example.com ',apps:['gta','arc'],platforms:['android','web'],consent:true,website:''};
const address=hash('tester@example.com');
const getLink=mail=>{
  const match=mail.text.match(/#confirm=([a-f0-9]{64})\.([a-f0-9]{64})/);
  return {id:match[1],token:match[2]};
};
const key=(collection,id=address)=>collection+'/'+id;
function setup() {
  const db=new MemoryDb(); const mails=[]; let t=1000000000;
  const svc=registrationService({db,sendMail:async mail=>{mails.push(mail)},rateSecret:()=> 'test-key',now:()=>t});
  return {db,mails,svc,advance:ms=>t+=ms};
}

test('validates and normalizes data and exact consent',()=>{
  assert.deepEqual(parseSignup(req),{email:'tester@example.com',apps:['arc','gta'],platforms:['android','web']});
  for(const invalid of [{email:'not-an-email'},{apps:[]},{apps:['bogus']},{platforms:['pc']},{consent:'true'},{email:'x@example.com\nBcc:evil@example.com'}]){
    assert.throws(()=>parseSignup({...req,...invalid}));
  }
});
test('signup only activates after verified email, supports all apps and updated preferences',async()=>{
  const {svc,db,mails,advance}=setup();
  await svc.signup(req,'1.1.1.1');
  assert.equal(mails.length,1);
  assert.equal(db.data.has(key(COLLECTIONS.active)),false);
  assert.equal(db.data.get(key(COLLECTIONS.pending)).email,'tester@example.com');
  const first=getLink(mails[0]);
  await assert.rejects(svc.confirm({...first,token:'0'.repeat(64)}));
  await svc.confirm(first);
  const firstRecord=db.data.get(key(COLLECTIONS.active));
  assert.deepEqual(firstRecord.apps,['arc','gta']);
  assert.equal(db.data.has(key(COLLECTIONS.pending)),false);
  assert.match(await svc.confirm(first),/already confirmed/);
  advance(61000);
  await svc.signup({...req,apps:['uag','arc','gta']},'1.1.1.1');
  assert.deepEqual(db.data.get(key(COLLECTIONS.active)).apps,['arc','gta']);
  await svc.confirm(getLink(mails[1]));
  assert.deepEqual(db.data.get(key(COLLECTIONS.active)).apps,['uag','arc','gta']);
  assert.equal(db.data.get(key(COLLECTIONS.active)).unsubscribeToken,firstRecord.unsubscribeToken);
});
test('unsubscribe requires correct secret and removes both active and pending preferences',async()=>{
  const {svc,db,mails,advance}=setup();
  await svc.signup(req,'1.1.1.1');await svc.confirm(getLink(mails[0]));
  const subscription=db.data.get(key(COLLECTIONS.active));
  advance(61000);await svc.signup({...req,apps:['uag']},'1.1.1.1');
  await assert.rejects(svc.unsubscribe({id:address,token:'0'.repeat(64)}));
  await svc.unsubscribe({id:address,token:subscription.unsubscribeToken});
  assert.equal(db.data.has(key(COLLECTIONS.active)),false);
  assert.equal(db.data.has(key(COLLECTIONS.pending)),false);
  await assert.rejects(svc.confirm(getLink(mails[1])));
});
test('duplicate requests, honeypot and expiry prevent abusive or invalid activation',async()=>{
  const {svc,db,mails,advance}=setup();
  await svc.signup({...req,website:'bot'},'1.1.1.1');
  assert.equal(mails.length,0);
  for(let i=0;i<3;i++) await svc.signup(req,'1.1.1.1');
  assert.equal(mails.length,1);
  advance(49*3600000);
  await assert.rejects(svc.confirm(getLink(mails[0])));
  await cleanExpired(db,1000000000+49*3600000);
  assert.equal(db.data.has(key(COLLECTIONS.pending)),false);
  assert.equal([...db.data.keys()].some(k=>k.startsWith(COLLECTIONS.rates+'/')),false);
});
test('email and IP limits apply across distinct valid requests',async()=>{
  const {svc,mails,advance}=setup();
  for(let i=0;i<5;i++){await svc.signup(req,'1.1.1.1');advance(61000);}
  assert.equal(mails.length,4);
  for(let i=0;i<21;i++) await svc.signup({...req,email:'other'+i+'@example.com'},'1.1.1.1');
  await assert.rejects(svc.signup({...req,email:'too-many@example.com'},'1.1.1.1'),/Too many/);
});
test('provider failure never reports a successful registration',async()=>{
  const db=new MemoryDb();
  const svc=registrationService({db,rateSecret:()=> 'key',sendMail:async()=>{throw new Error('provider unavailable')}});
  await assert.rejects(svc.signup(req,'1.1.1.1'),/could not send/);
  assert.equal(db.data.has(key(COLLECTIONS.active)),false);
});
test('HTTP endpoint denies external origins and accepts only JSON POST',async()=>{
  const {svc}=setup();
  const handler=buildHandler(svc);
  const run=async(overrides={})=>{
    const result={};
    const res={set(){},status(code){result.code=code;return this;},json(data){result.data=data;return this;}};
    await handler({method:'POST',path:'/api/beta/signup',get:()=> 'https://uniteagamer.com',is:()=>true,body:req,ip:'1.1.1.1',...overrides},res);
    return result;
  };
  assert.equal((await run({method:'GET'})).code,405);
  assert.equal((await run({get:()=> 'https://bad.example'})).code,403);
  assert.equal((await run({is:()=>false})).code,400);
  assert.equal((await run({path:'/api/beta/unknown'})).code,404);
  assert.equal((await run()).code,200);
});
test('Google Play consent is separate, versioned, and activates only on confirmation; unchecked signup does not withdraw existing consent',async()=>{
  const {PLAY_CONSENT_VERSION}=require('../uag_beta_registration');
  const {svc,db,mails,advance}=setup();
  const opted={...req,playTesterConsent:true,playConsentVersion:PLAY_CONSENT_VERSION};
  assert.throws(()=>parseSignup({...opted,platforms:['ios']}));
  assert.throws(()=>parseSignup({...opted,playConsentVersion:'obsolete'}));
  assert.equal(parseSignup({...req,playTesterConsent:'true'}).playTesterConsent,undefined);
  await svc.signup(opted,'1.1.1.1');
  assert.equal(db.data.get(key(COLLECTIONS.pending)).playTesterConsent,true);
  assert.equal(db.data.has(key(COLLECTIONS.active)),false);
  await svc.confirm(getLink(mails[0]));
  assert.equal(db.data.get(key(COLLECTIONS.active)).playConsentVersion,PLAY_CONSENT_VERSION);
  assert.equal(db.data.get(key(COLLECTIONS.active)).playTesterConsent,true);
  advance(61000);
  await svc.signup(req,'1.1.1.1');
  assert.equal(db.data.get(key(COLLECTIONS.active)).playTesterConsent,true);
  assert.equal(mails.length,1);
  assert.equal(db.data.get(key(COLLECTIONS.active)).playTesterConsent,true);
});

 test('verified identical signup does not send or modify consent, including reordered choices',async()=>{
  const {svc,db,mails,advance}=setup();
  await svc.signup(req,'1.1.1.1'); await svc.confirm(getLink(mails[0]));
  const before=structuredClone(db.data.get(key(COLLECTIONS.active)));
  advance(61000);
  const response=await svc.signup({...req,apps:['arc','gta'],platforms:['web','android']},'1.1.1.1');
  assert.equal(mails.length,1);
  assert.deepEqual(db.data.get(key(COLLECTIONS.active)),before);
  assert.equal(db.data.has(key(COLLECTIONS.pending)),false);
  await svc.signup({...req,apps:['uag']},'1.1.1.1');
  const pending=structuredClone(db.data.get(key(COLLECTIONS.pending)));
  assert.equal(await svc.signup(req,'1.1.1.1'),response);
  assert.deepEqual(db.data.get(key(COLLECTIONS.pending)),pending);
  assert.match(await svc.confirm(getLink(mails[0])),/already confirmed/);
  await svc.confirm(getLink(mails[1]));
  assert.equal(db.data.get(key(COLLECTIONS.active)).firstConfirmedAt,before.firstConfirmedAt);
});

test('cumulative subscriptions, subsets, and scoped Play consent',async()=>{
  const {PLAY_CONSENT_VERSION}=require('../uag_beta_registration');
  const {svc,db,mails,advance}=setup();
  const submit=async(apps,play=false)=>svc.signup({...req,apps,playTesterConsent:play,playConsentVersion:PLAY_CONSENT_VERSION},'1.1.1.1');
  await submit(['uag'],true); await svc.confirm(getLink(mails[0]));
  advance(61000); await submit(['arc']); await svc.confirm(getLink(mails[1]));
  advance(61000); await submit(['gta']); await svc.confirm(getLink(mails[2]));
  const record=db.data.get(key(COLLECTIONS.active));
  assert.deepEqual(record.apps,['uag','arc','gta']); assert.deepEqual(record.playApps,['uag']);
  await submit(['gta']); await submit(['uag','arc','gta']); await submit(['uag'],true);
  assert.equal(mails.length,3); assert.deepEqual(db.data.get(key(COLLECTIONS.active)),record);
  await submit(['arc','gta'],true); assert.equal(mails.length,4);
  await svc.confirm(getLink(mails[3]));
  assert.deepEqual(db.data.get(key(COLLECTIONS.active)).playApps,['uag','arc','gta']);
  await submit(['uag','arc','gta'],true); assert.equal(mails.length,4);
});
