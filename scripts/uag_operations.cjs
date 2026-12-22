'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {hash,COLLECTIONS}=require('../functions/uag_beta_registration');
const {tables,reviewable}=require('../functions/uag_participation');
const catalogue=require('../functions/uag_catalogue.json');
const scopes={
  reviews:['applications','rounds','assignments','feedback'],
  partnerships:['partners','referrals','commissions'],
  outreach:['people','history','active','deliveries'],
};
const random=()=>crypto.randomBytes(32).toString('hex');
const code=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
function csv(rows){
  const headers=[...new Set(rows.flatMap(Object.keys))];
  const quote=v=>{
    const s=typeof v==='object'?JSON.stringify(v):String(v??'');
    return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  };
  return [headers,...rows.map(r=>headers.map(k=>r[k]))].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
}
function amount(minor,bps){
  assert(Number.isSafeInteger(minor)&&minor>0&&Number.isInteger(bps)&&bps>=0&&bps<=10000);
  return Number((BigInt(minor)*BigInt(bps)+5000n)/10000n);
}
// No live adapter or approved terms are supplied. Only trusted, verified records
// from a future payment integration can be used to drive this state machine.
function ledger(db,policy=null,now=Date.now){
  const ref=(name,id)=>db.collection(tables[name]).doc(id);
  function enabled(){
    assert(policy?.termsApproved===true && policy.integrationApproved===true &&
      code(policy.version) && /^[A-Z]{3}$/.test(policy.currency) && typeof policy.verify==='function','Programme inactive');
  }
  async function attribute(event){
    enabled();
    assert(await policy.verify(event) && code(event.identifier) && code(event.customer) && event.fraudCleared===true);
    const key=hash('customer|'+event.customer);
    return db.runTransaction(async tx=>{
      const partner=(await tx.get(ref('partners',event.identifier))).data();
      assert(partner?.status==='approved'&&partner.identifier===event.identifier && partner.id!==event.customer,'Invalid attribution');
      tx.create(ref('referrals',key),{partner:event.identifier,customer:event.customer,at:now(),version:policy.version});
    });
  }
  async function record(event){
    enabled();
    assert(await policy.verify(event) && event.eligible===true && event.fraudCleared===true &&
      code(event.transaction)&&code(event.customer)&&event.currency===policy.currency);
    return db.runTransaction(async tx=>{
      const origin=(await tx.get(ref('referrals',hash('customer|'+event.customer)))).data();
      assert(origin && origin.version===policy.version);
      const partner=(await tx.get(ref('partners',origin.partner))).data();
      assert(partner?.status==='approved' && partner.id!==event.customer);
      const commission=amount(event.minor,policy.bps);
      tx.create(ref('commissions',hash(event.transaction)),{transaction:event.transaction,customer:event.customer,
        partner:origin.partner,currency:event.currency,eligibleMinor:event.minor,commissionMinor:commission,
        bps:policy.bps,version:policy.version,status:'pending',at:now(),history:[]});
      return commission;
    });
  }
  async function transition(event){
    enabled();
    assert(await policy.verify(event) && code(event.transaction));
    return db.runTransaction(async tx=>{
      const item=ref('commissions',hash(event.transaction));
      const prior=(await tx.get(item)).data();
      assert(prior && prior.status!=='reversed');
      const reversal=['refund','cancellation','fraud'].includes(event.action);
      const status=reversal?'reversed':event.action;
      assert(reversal || (status==='approved' && prior.status==='pending') ||
        (status==='paid'&&prior.status==='approved'&&code(event.payment)));
      const history=[...prior.history,{at:now(),action:event.action}];
      tx.set(item,{...prior,status,history,...(status==='paid'?{payment:event.payment}:{}),
        ...(reversal?{recoveryMinor:prior.status==='paid'?prior.commissionMinor:0}:{})});
    });
  }
  return {attribute,record,transition};
}
function operations({db,role,actor,now=Date.now}){
  assert(actor && (role==='owner'||Object.hasOwn(scopes,role)));
  const collections=role==='owner'?[...new Set(Object.values(scopes).flat())]:scopes[role];
  const open=name=>{assert(collections.includes(name),'Role denied');return db.collection(tables[name]||COLLECTIONS[name]);};
  const ref=(name,id)=>{assert(code(id));return open(name).doc(id);};
  const raw=(name,id)=>db.collection(tables[name]).doc(id);
  const audit=(tx,action,target)=>tx.create(raw('history',random()),{actor,action,target,at:now()});
  async function rows(name,filter=''){
    const result=await open(name).get();
    return result.docs.map(d=>{
      const {unsubscribeToken,lastConfirmationHash,tokenHash,...safe}=d.data();
      return {...safe,key:d.id};
    }).filter(row=>JSON.stringify(row).toLowerCase().includes(filter.toLowerCase()));
  }
  async function status(name,id,value){
    const statuses={applications:['approved','declined','suspended'],partners:['approved','declined','suspended'],
      assignments:['revoked'],rounds:['closed'],feedback:['reviewed','revision-requested','resolved']};
    assert(statuses[name]?.includes(value));
    return db.runTransaction(async tx=>{
      const item=ref(name,id),data=(await tx.get(item)).data();
      assert(data);
      if(name==='partners'&&value==='approved')data.identifier=id;
      tx.set(item,{...data,status:value,updatedAt:now()});
      audit(tx,name+' '+value,id);
    });
  }
  async function round({project,title,until,format,content,previous,approved}){
    open('rounds');
    assert(approved===true && catalogue.projects[project]?.interests.includes('review'));
    assert(typeof title==='string'&&title.trim()&&title.length<=160&&until>now()&&Number.isSafeInteger(until));
    assert(Buffer.isBuffer(content)&&content.length>0&&content.length<=24*1024*1024);
    assert((format==='pdf'&&content.subarray(0,5).toString()==='%PDF-') || format==='txt');
    const id=random(),material=random();
    const chunks=[];
    for(let at=0;at<content.length;at+=384000)chunks.push(content.subarray(at,at+384000).toString('base64'));
    // Material has no discoverable public path. Only a committed round can grant access.
    try{
      for(const [i,data] of chunks.entries())await raw('materials',material+'-'+i).create({data});
      await db.runTransaction(async tx=>{
        let revision=1;
        if(previous){
          const old=ref('rounds',previous),prior=(await tx.get(old)).data();
          assert(prior?.project===project&&!prior.replacedBy);
          revision=prior.revision+1;
          tx.set(old,{...prior,status:'closed',replacedBy:id});
        }
        tx.create(ref('rounds',id),{title,project,revision,previous:previous||null,material,format,parts:chunks.length,approved,until,status:'open',createdAt:now()});
        audit(tx,'approved revision '+revision,id);
      });
      return id;
    }catch(error){
      const exists=await ref('rounds',id).get();
      if(!exists.exists)for(const i of chunks.keys())await raw('materials',material+'-'+i).delete();
      throw error;
    }
  }
  async function assign(user,round){
    const id=hash(user+'|'+round);
    await db.runTransaction(async tx=>{
      const app=(await tx.get(ref('applications',user))).data();
      const r=(await tx.get(ref('rounds',round))).data();
      const person=(await tx.get(raw('people',user))).data();
      assert(r?.status==='open'&&r.approved&&r.until>now()&&app?.status==='approved'&&app.projects.includes(r.project));
      assert(Object.keys(person?.grants||{}).some(s=>reviewable(s)&&s.startsWith(r.project+':')));
      tx.create(ref('assignments',id),{user,round,revision:r.revision,project:r.project,status:'assigned',assignedAt:now()});
      audit(tx,'assigned',id);
    });
    return id;
  }
  async function campaign({scope,subject,text,campaign,sendMail}){
    assert(code(campaign)&&subject.trim()&&text.trim()&&!/[\r\n]/.test(subject));
    const people=(await rows('people')).filter(p=>Object.hasOwn(p.grants,scope));
    if(!sendMail)return people.length;
    assert(role==='owner'||role==='outreach');
    const definition=ref('deliveries',campaign);
    const fingerprint=hash(JSON.stringify([scope,subject,text]));
    await db.runTransaction(async tx=>{
      const prior=(await tx.get(definition)).data();
      if(prior)assert(prior.fingerprint===fingerprint);
      else tx.create(definition,{fingerprint,scope,actor,at:now()});
    });
    let sent=0;
    for(const p of people){
      const receipt=ref('deliveries',hash(campaign+'|'+p.key));
      const to=await db.runTransaction(async tx=>{
        const current=(await tx.get(ref('people',p.key))).data();
        if(!current?.grants?.[scope] || (await tx.get(receipt)).exists)return;
        tx.create(receipt,{status:'reserved',campaign,at:now()});
        return current.email;
      });
      if(!to)continue;
      await sendMail({to,subject,text:text+'\n\nMobCorp Ltd · Unite A Gamer\nManage preferences or unsubscribe at https://uniteagamer.com/involved/?manage=1#choose\ncontact@mobcorp.co.uk',idempotencyKey:receipt.id});
      await receipt.update({status:'sent'});sent++;
    }
    return sent;
  }
  return {collections,rows,status,round,assign,campaign};
}
module.exports={operations,ledger,amount,csv};
