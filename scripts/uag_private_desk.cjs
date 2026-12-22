'use strict';
// Private desktop console only. No HTTP listener. Use the same Google identity
// for the project permission check and the Firestore client.
const runtime=require('node:module').createRequire(require.resolve('../deployment/website-beta/package.json'));
const {execFileSync}=require('node:child_process');
const {GoogleAuth,OAuth2Client}=runtime('google-auth-library');
const {Firestore}=runtime('@google-cloud/firestore');
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline/promises');
const {operations,csv}=require('./uag_operations.cjs');
const {hash,sendResend}=require('../functions/uag_beta_registration');
const assert=require('node:assert/strict');
const projectId='unite-a-gamer';
async function start(){
  assert(!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_API_USE_MTLS_ENDPOINT);
  const auth=new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']});
  let client,identity;
  if(process.env.GOOGLE_APPLICATION_CREDENTIALS || process.argv.includes('--adc')){
    client=await auth.getClient();
    identity=(await auth.getCredentials()).client_email || (await client.request({url:'https://www.googleapis.com/oauth2/v3/userinfo'})).data.sub;
  }else{
    const gcloud=(...args)=>execFileSync(process.platform==='win32'?'gcloud.cmd':'gcloud',args,
      {encoding:'utf8',windowsHide:true,shell:process.platform==='win32',stdio:['ignore','pipe','ignore']}).trim();
    identity=gcloud('config','get-value','account');
    assert(/^[a-zA-Z0-9.+_-]+@[a-zA-Z0-9.-]+$/.test(identity));
    client=new OAuth2Client();
    client.refreshHandler=async()=>({access_token:gcloud('auth','print-access-token','--account='+identity),expiry_date:Date.now()+2400000});
    client.setCredentials(await client.refreshHandler());
  }
  const {data}=await client.request({url:'https://cloudresourcemanager.googleapis.com/v1/projects/'+projectId+':testIamPermissions',
    method:'POST',data:{permissions:['resourcemanager.projects.setIamPolicy']}});
  const owner=data.permissions?.includes('resourcemanager.projects.setIamPolicy');
  assert(identity,'Missing authenticated operator identity');
  const db=new Firestore({projectId,authClient:client});
  const ui=readline.createInterface({input:process.stdin,output:process.stdout});
  const ask=async prompt=>(await ui.question(prompt+' > ')).trim();
  try{
    const grant=owner?null:(await db.collection('uag_website_operators').doc(hash(identity)).get()).data();
    assert(owner || (['reviews','partnerships','outreach'].includes(grant?.role) && grant.until>Date.now()),'No current role');
    const role=owner?(process.argv.includes('--preview')?'owner':await ask('Choose workspace  owner / reviews / partnerships / outreach')):grant.role;
    const op=operations({db,actor:hash(identity),role});
    if(process.argv.includes('--preview')){
      for(const name of op.collections)console.log(name,(await db.collection(require('../functions/uag_participation').tables[name]||require('../functions/uag_beta_registration').COLLECTIONS[name]).count().get()).data().count);
      return;
    }
    console.log('UAG · Private administration · '+role+'\n'+op.collections.join(' / '));
    console.log('Search people by project, consent or route, applications by role or status, and commissions by currency or payment state.');
    for(;;){
      const action=await ask('list / export / status / round / assign / message / quit');
      if(action==='quit')break;
      try{
        if(!owner){
          const permission=(await db.collection('uag_website_operators').doc(hash(identity)).get()).data();
          if(permission?.role!==role||permission.until<=Date.now())break;
        }
        if(action==='list'||action==='export'){
          const name=await ask('Collection'),rows=await op.rows(name,await ask('Filter, blank for all'));
          console.log(rows.length+' matching records');
          if(action==='list') for(const row of rows)console.log(JSON.stringify(row,null,2));
          else if(await ask('Type EXPORT to save this private report outside the repository')==='EXPORT'){
            const folder=path.join(require('node:os').homedir(),'UAG-Private-Reports');
            fs.mkdirSync(folder,{recursive:true,mode:0o700});
            const file=path.join(folder,name+'-'+Date.now()+'.csv');
            fs.writeFileSync(file,csv(rows),{flag:'wx',mode:0o600});console.log(file);
          }
        }else if(action==='status'){
          const name=await ask('applications / partners / rounds / assignments / feedback');
          const key=await ask('Record key');
          const value=await ask('approved / declined / suspended / closed / revoked / reviewed / revision-requested / resolved');
          if(await ask('Type SAVE to apply')==='SAVE')await op.status(name,key,value);
        }else if(action==='round'){
          const project=await ask('Project code'),title=await ask('Reviewer-facing title');
          const previous=await ask('Prior round key for a revision, otherwise blank');
          const until=Date.parse(await ask('Closing timestamp including time zone'));
          const file=await ask('Approved local PDF or TXT absolute path');
          if(await ask('Type APPROVED to store this revision privately and close any prior round')==='APPROVED'){
            console.log('Round key',await op.round({project,title,previous,until,format:path.extname(file).slice(1).toLowerCase(),content:fs.readFileSync(file),approved:true}));
          }
        }else if(action==='assign'){
          const user=await ask('Approved application key'),round=await ask('Open round key');
          if(await ask('Type ASSIGN to grant access')==='ASSIGN')console.log('Assignment key',await op.assign(user,round));
        }else if(action==='message'){
          const details={scope:await ask('Exact confirmed scope'),campaign:await ask('Unique campaign ID'),subject:await ask('Subject'),text:fs.readFileSync(await ask('Plain text body file'),'utf8')};
          const count=await op.campaign(details);
          console.log('Eligible',count,'\n',details.subject,'\n',details.text);
          if(count && await ask('Type SEND '+details.campaign+' to deliver')==='SEND '+details.campaign){
            assert(process.env.UAG_BETA_RESEND_API_KEY);
            console.log('Sent',await op.campaign({...details,sendMail:m=>sendResend({...m,apiKey:process.env.UAG_BETA_RESEND_API_KEY,from:'Unite A Gamer <contact@mobcorp.co.uk>'})}));
          }
        }
      }catch(error){console.error('Operation rejected or incomplete. Check role, record, state and required inputs.',error.code||'');}
    }
  }finally{ui.close();await db.terminate();}
}
start().catch(error=>{console.error('Private administration unavailable. Verify project owner ADC, identity and dependencies.',error.code||'');process.exitCode=1;});
