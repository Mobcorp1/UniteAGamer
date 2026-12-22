'use strict';
const crypto = require('node:crypto');
const catalog = require('./uag_catalogue.json');
const names = ['operators','people','requests','sessions','applications','rounds','assignments','materials','feedback','history','referrals','commissions','partners','deliveries'];
const tables = Object.fromEntries(names.map(k => [k,'uag_website_'+k]));
const secret = () => crypto.randomBytes(32).toString('hex');
const valid = s => typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
const version = 'participation-v1';
const accepted = 'Request received. If verification is needed, check your inbox. For an existing registration, use Manage preferences.';
const hour = 3600000;
const reviewable = scope => ['advance','review'].includes(scope.split(':')[1]);
function participation({db,now,sendMail,rateSecret,normalizeEmail,hash,HttpError,COLLECTIONS}) {
  const ref = (type,key) => db.collection(tables[type] || COLLECTIONS[type]).doc(key);
  function requireThat(value, message='Check your details and try again.',status=400) {
    if (!value) throw new HttpError(status,message);
  }
  function field(value,max=120,required=true) {
    requireThat(typeof value==='string' && value.trim().length<=max && (!required || value.trim()) && !/[\u0000-\u0008\u000b-\u001f]/.test(value.replace(/\r\n/g,'\n')));
    return value.trim();
  }
  const permitted = scope => {
    if(typeof scope!=='string') return false;
    const [id,kind,route,...extra] = scope.split(':');
    if(extra.length || !catalog.projects[id]?.interests?.includes(kind)) return false;
    if(kind==='education') return catalog.roles.includes(route);
    if(kind==='partner') return catalog.partners.includes(route);
    return route===undefined;
  };
  function describe(scope) {
    const [project,kind,route] = scope.split(':');
    return [catalog.projects[project].title,catalog.scopes[kind],route].filter(Boolean).join(' / ');
  }
  async function request(body,ip) {
    if(body.website) return accepted;
    const email = normalizeEmail(body.email);
    const manage = body.manage===true;
    const scopes = manage ? [] : body.scopes;
    requireThat(body.adult===true && (manage || body.consent===true),'Please confirm adult participation and your choices.');
    requireThat(Array.isArray(scopes) && (manage || scopes.length>0) && scopes.length<=12 && scopes.every(permitted));
    const id = hash(email), timestamp=now(), bucket=Math.floor(timestamp/hour);
    const ipKey=crypto.createHmac('sha256',rateSecret()).update(String(ip||'unknown')).digest('hex');
    const counters=[ref('rates','portal-ip-'+ipKey+'-'+bucket),ref('rates','portal-mail-'+id+'-'+bucket)];
    const code=secret(), key=hash(code), challenge=ref('requests',key);
    const selected=await db.runTransaction(async tx=>{
      const [user,ipRate,mailRate]=await Promise.all([ref('people',id),...counters].map(r=>tx.get(r)));
      const used=mailRate.data()||{};
      const requested=[...new Set(scopes)].sort().filter(s=>!user.data()?.grants?.[s]);
      requireThat((ipRate.data()?.count||0)<25,'Please try again later.',429);
      tx.set(counters[0],{count:(ipRate.data()?.count||0)+1,expiresAt:timestamp+2*hour});
      if(!manage && !requested.length) return null;
      if((used.count||0)>=4 || (timestamp-used.at<60000 && used.signature===hash(JSON.stringify(requested)))) return null;
      tx.set(counters[1],{count:(used.count||0)+1,at:timestamp,signature:hash(JSON.stringify(requested)),expiresAt:timestamp+2*hour});
      tx.set(challenge,{id,email,manage,requested,version,requestedAt:timestamp,expiresAt:timestamp+hour/2});
      return requested;
    });
    if(!selected) return accepted;
    try {
      await sendMail({to:email,subject:manage?'Manage your Unite A Gamer preferences':'Verify your Unite A Gamer interests',
        text:(manage?'Access your personal preferences and review desk.':'Please confirm only if you requested these emails or activities.\n\n'+selected.map(describe).join('\n'))+
        '\n\nOpen this private link and confirm within 30 minutes. Never forward this email.\nhttps://uniteagamer.com/involved/#access='+code+
        '\n\nIf this was not you, ignore this message. Nothing changes until you confirm.\nMobCorp Ltd Â· contact@mobcorp.co.uk',
        idempotencyKey:'participation-'+key});
    } catch {
      await challenge.delete();
      throw new HttpError(503,'The email could not be sent. Try again in a minute.');
    }
    return accepted;
  }
  async function enter(body) {
    requireThat(valid(body.access) && body.adult===true);
    const challenge=ref('requests',hash(body.access)), raw=secret();
    return db.runTransaction(async tx=>{
      const pending=(await tx.get(challenge)).data(), time=now();
      requireThat(pending && time<pending.expiresAt && pending.version===version,'This link has expired or has already been used.',403);
      const {id,email,requested,requestedAt}=pending;
      const person=ref('people',id), user=(await tx.get(person)).data()||{};
      requireThat(!user.revokedAt || user.revokedAt<requestedAt,'Request a fresh link after changing preferences.',403);
      if(requested.length) {
        requireThat(body.consent===true && requested.every(permitted));
        const grants={...user.grants};
        for(const scope of requested) grants[scope] ||= {version,requestedAt,verifiedAt:time,adult:true};
        tx.set(person,{...user,email,grants});
        tx.set(ref('history',secret()),{id,action:'confirm',scopes:requested,version,at:time});
      }
      tx.delete(challenge);
      tx.set(ref('sessions',hash(raw)),{id,email,expiresAt:time+hour/2});
      return {session:raw};
    });
  }
  async function preview(body) {
    requireThat(valid(body.access));
    const p=(await ref('requests',hash(body.access)).get()).data();
    requireThat(p && p.expiresAt>now(),'Link expired. Please request a new one.',403);
    return {choices:p.requested.map(describe)};
  }
  async function desk(body) {
    requireThat(valid(body.session),'Request a private access link.',403);
    const session=ref('sessions',hash(body.session));
    return db.runTransaction(async tx=>{
      const actor=(await tx.get(session)).data();
      requireThat(actor && actor.expiresAt>now(),'Session expired. Request a new link.',403);
      if(body.operation==='exit'){tx.delete(session);return {closed:true};}
      const id=actor.id;
      const person=ref('people',id), beta=ref('active',id), application=ref('applications',id);
      const [u,b,a]=await Promise.all([person,beta,application].map(r=>tx.get(r)));
      const user=u.data()||{}, grants=user.grants||{}, profile=a.data(), tester=b.data();
      const scopes=Object.keys(grants);
      if(body.operation==='withdraw'){
        const {scope}=body;
        if(scope?.startsWith('beta:') && tester){
          const app=scope.slice(5);
          requireThat(tester.apps.includes(app));
          const apps=tester.apps.filter(x=>x!==app);
          const playApps=(tester.playApps || (tester.playTesterConsent?tester.apps:[])).filter(x=>apps.includes(x));
          if(!apps.length) tx.delete(beta);
          else tx.set(beta,{...tester,apps,playApps,playTesterConsent:!!playApps.length,playConsentVersion:playApps.length?tester.playConsentVersion:null});
          tx.delete(ref('pending',id));
        } else if(scope==='play' && tester){
          tx.set(beta,{...tester,playApps:[],playTesterConsent:false,playConsentVersion:null});
          tx.delete(ref('pending',id));
        } else {
          requireThat(scopes.includes(scope));
          delete grants[scope];
          tx.set(person,{grants,revokedAt:now(),...(Object.keys(grants).length?{email:actor.email}:{})});
          if(profile && reviewable(scope)) {
            const keep=profile.projects.filter(p=>Object.keys(grants).some(s=>reviewable(s)&&s.startsWith(p+':')));
            if(keep.length)tx.set(application,{...profile,projects:keep});
            else tx.delete(application);
          }
          if(scope.includes(':partner:'))tx.delete(ref('partners',hash(id+'|'+scope)));
        }
        tx.set(ref('history',secret()),{id,action:'withdraw',scope,at:now()});
        return {saved:true};
      }
      if(body.operation==='apply'){
        const projects=[...new Set(scopes.filter(reviewable).map(s=>s.split(':')[0]))];
        requireThat(projects.length && body.consent===true && body.adult===true);
        tx.set(application,{id,projects,name:field(body.name),role:field(body.role),organisation:field(body.organisation,160,false),
          expertise:field(body.expertise,500),contribution:field(body.contribution,180),availability:field(body.availability),
          status:'pending',submittedAt:now(),version,adult:true});
        return {saved:true};
      }
      if(body.operation==='partner'){
        requireThat(scopes.includes(body.scope) && body.scope.includes(':partner:') && body.consent===true);
        const partner=ref('partners',hash(id+'|'+body.scope));
        const prior=(await tx.get(partner)).data();
        requireThat(!prior||prior.status!=='approved','Please contact the team to amend an approved account.');
        tx.set(partner,{id,scope:body.scope,name:field(body.name),organisation:field(body.organisation,160,false),
          proposal:field(body.proposal,800),status:'pending',submittedAt:now(),version});
        return {saved:true};
      }
      const eligible = p=>profile?.status==='approved' && profile.projects.includes(p) && scopes.some(s=>reviewable(s)&&s.startsWith(p+':'));
      async function access(assignment) {
        if(!assignment || assignment.user!==id || !eligible(assignment.project) || assignment.status!=='assigned' ||
          assignment.assignedAt<profile.submittedAt || assignment.assignedAt<Math.max(...scopes.filter(s=>reviewable(s)&&s.startsWith(assignment.project+':')).map(s=>grants[s].verifiedAt)))return;
        const round=(await tx.get(ref('rounds',assignment.round))).data();
        if(round?.status==='open' && round.approved && round.project===assignment.project &&
          round.revision===assignment.revision && round.until>now())return round;
      }
      if(body.operation==='view'){
        const tasks=[];
        if(profile?.status==='approved'){
          const docs=await tx.get(db.collection(tables.assignments).where('user','==',id));
          for(const doc of docs.docs){
            const round=await access(doc.data());
            if(round)tasks.push({key:doc.id,title:round.title,revision:round.revision,until:round.until});
          }
        }
        return {scopes,beta:tester?.apps||[],play:!!tester?.playTesterConsent,status:profile?.status||'',tasks};
      }
      requireThat(valid(body.task));
      const assignment=ref('assignments',body.task), task=(await tx.get(assignment)).data();
      const round=await access(task);
      requireThat(round,'You do not have access to this revision.',403);
      if(body.operation==='material'){
        const part=body.part??0;
        requireThat(Number.isInteger(part)&&part>=0&&part<round.parts);
        const m=(await tx.get(ref('materials',round.material+'-'+part))).data();
        requireThat(m,'Material unavailable.',404);
        return {data:m.data,format:round.format,parts:round.parts};
      }
      requireThat(body.operation==='feedback' && body.consent===true && Array.isArray(body.notes) && body.notes.length===catalog.fields.length);
      const notes=body.notes.map(note=>field(note,450));
      tx.create(ref('feedback',body.task),{user:id,round:task.round,revision:task.revision,notes,submittedAt:now(),status:'submitted'});
      tx.set(assignment,{...task,status:'completed',completedAt:now()});
      return {saved:true};
    });
  }
  return {request,preview,enter,desk};
}
module.exports={participation,tables,reviewable};
