'use strict';
// Owner-operated, read-only export. No service account key or public endpoint.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PROJECT = 'unite-a-gamer';
const COLLECTION = 'uag_website_beta_subscriptions';
const PREFIX = `projects/${PROJECT}/databases/(default)/documents/${COLLECTION}/`;
const BASE = 'https://firestore.googleapis.com/v1/' + PREFIX.slice(0,-1);
const APPS = {uag:'UAG',arc:'ARC-RAIDERS',gta:'GTA-HUB'};
const FIELDS = ['email','apps','platforms','consentVersion','consentRequestedAt','confirmedAt','playTesterConsent','playConsentVersion','playApps'];
const PLAY_VERSION = '2026-12-16-play-v1';
const VALID_CONSENT = '2026-12-14-v1';

function invalid() { throw new Error('Invalid or inconsistent active registration; no CSV generated. Review the private registry.'); }
function list(f, allowed, required) {
  const arr = f?.arrayValue?.values ?? (f?.arrayValue ? [] : null);
  if (!Array.isArray(arr)) invalid();
  const values = arr.map(x=>x?.stringValue);
  if (values.some(x=>!allowed.includes(x)) || new Set(values).size!==values.length || (required && !values.length)) invalid();
  return values;
}
function time(f) {
  const v = f?.integerValue;
  if (typeof v !== 'string' || !/^\d+$/.test(v)) invalid();
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) invalid();
  return n;
}
function parseRecord(doc, snapshot) {
  const f = doc?.fields;
  const email = f?.email?.stringValue;
  if (typeof email !== 'string' || email!==email.trim().toLowerCase() || email.length>254 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(email) ||
      email.split('@')[0].length>64 || email.includes('..') || email.startsWith('.') || email.split('@')[0].endsWith('.')) invalid();
  const sha = crypto.createHash('sha256').update(email).digest('hex');
  if (doc.name !== PREFIX+sha || f.consentVersion?.stringValue!==VALID_CONSENT) invalid();
  const apps = list(f.apps,Object.keys(APPS),true);
  const platforms = list(f.platforms,['android','ios','web'],false);
  const requested = time(f.consentRequestedAt), confirmed = time(f.confirmedAt);
  if (confirmed < requested || confirmed > snapshot) invalid();
  const play = platforms.includes('android') && f.playTesterConsent?.booleanValue===true &&
      f.playConsentVersion?.stringValue===PLAY_VERSION;
  // Do not emit spreadsheet formula-looking values in CSV. Retain them in a
  // separate protected JSON file for individual owner review, not bulk upload.
  const playApps = play ? (f.playApps ? list(f.playApps,apps,false) : apps) : [];
  return {email,apps,platforms,play,playApps,safe:!/^[-+=@]/.test(email)};
}
async function readRegistry(token, fetcher=fetch, clock=Date.now) {
  if (typeof token !== 'string' || !token.trim() || /\s/.test(token)) throw new Error('Google Cloud authentication required.');
  // A single readTime across all pages gives a consistent snapshot. Five
  // seconds avoids minor clock skew. Regenerate immediately before upload.
  const snapshot = clock()-5000;
  const readTime = new Date(snapshot).toISOString();
  const rows = [], seenPages = new Set(), seenEmails = new Set();
  let page = '';
  do {
    const target = new URL(BASE);
    target.searchParams.set('pageSize','500');
    target.searchParams.set('orderBy','__name__');
    target.searchParams.set('readTime',readTime);
    for (const field of FIELDS) target.searchParams.append('mask.fieldPaths',field);
    if (page) target.searchParams.set('pageToken',page);
    let response;
    try { response = await fetcher(target,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token,'X-Goog-User-Project':PROJECT},signal:AbortSignal.timeout(30000)}); }
    catch (_) { throw new Error('Unable to read the private Firestore registry. No export created.'); }
    if (!response.ok) throw new Error('Firestore read failed (HTTP '+response.status+'). Check authorised Google Cloud account and project access.');
    let result;
    try {result=await response.json();} catch(_) {throw new Error('Invalid Firestore response.');}
    if (!result || typeof result !== 'object' || Array.isArray(result) ||
        (result.documents!==undefined && !Array.isArray(result.documents))) throw new Error('Invalid Firestore page.');
    for (const item of result.documents??[]) {
      const row=parseRecord(item,snapshot);
      if (seenEmails.has(row.email)) throw new Error('Duplicate registration in snapshot; no export created.');
      seenEmails.add(row.email); rows.push(row);
    }
    page=result.nextPageToken??'';
    if (typeof page!=='string' || (page && seenPages.has(page))) throw new Error('Invalid Firestore pagination.');
    if (page) seenPages.add(page);
  } while (page);
  return {rows,readTime};
}
function csv(emails) {
  if (!emails.length || emails.some(x=>typeof x!=='string'||/[,\r\n"]/.test(x)||/^[-+=@]/.test(x))) throw new Error('Unsafe or empty CSV refused.');
  return [...new Set(emails)].sort().join('\r\n')+'\r\n';
}
function planExport({rows,readTime}) {
  const files=new Map(), apps={};
  const manual=rows.filter(x=>!x.safe).map(({email,apps,platforms,play})=>({email,apps,platforms,play}));
  if (manual.length) files.set('MANUAL-REVIEW-DO-NOT-UPLOAD.json',JSON.stringify(manual,null,2)+'\n');
  for (const [id,label] of Object.entries(APPS)) {
    const selected=rows.filter(x=>x.apps.includes(id));
    const safe=selected.filter(x=>x.safe);
    const play=safe.filter(x=>(x.playApps ?? (x.play ? x.apps : [])).includes(id)).map(x=>x.email).sort();
    if (safe.length) files.set(label+'-verified-interest.csv',csv(safe.map(x=>x.email)));
    const batches=[];
    for (let i=0;i<play.length;i+=2000) {
      const filename=label+'-google-play'+(play.length>2000?'-'+String(i/2000+1).padStart(3,'0'):'')+'.csv';
      files.set(filename,csv(play.slice(i,i+2000))); batches.push(filename);
    }
    apps[id]={verifiedInterest:selected.length,googlePlayReady:play.length,androidWithoutPlayConsent:selected.filter(x=>x.platforms.includes('android')&&!(x.playApps ?? (x.play ? x.apps : [])).includes(id)).length,manualReview:selected.filter(x=>!x.safe).length,internalTrack100LimitExceeded:play.length>100,googlePlayFiles:batches};
  }
  const summary={project:PROJECT,collection:COLLECTION,snapshot:readTime,verifiedUnique:rows.length,manualReview:manual.length,apps,
    note:'Only files named google-play are intended for Google Play. No empty CSVs. Upload replaces the chosen Play email list: keep required manually added testers and check removals. Internal track allows 100 testers total; closed testing allows up to 2000 per list. Refresh before each upload. No upload performed.'};
  files.set('EXPORT-SUMMARY.json',JSON.stringify(summary,null,2)+'\n');
  return {files,summary};
}
function writeFiles(folder,files) {
  const info=fs.lstatSync(folder);
  if (!info.isDirectory()||info.isSymbolicLink()||fs.readdirSync(folder).length) throw new Error('Output must be a new empty private directory.');
  const written=[];
  try {
    for (const [name,data] of files) {
      if (!/^[a-zA-Z0-9.-]+$/.test(name)) throw new Error('Invalid export filename.');
      const file=path.join(folder,name);
      fs.writeFileSync(file,data,{encoding:'utf8',flag:'wx',mode:0o600});written.push(file);
    }
  } catch (_) {
    for(const file of written) fs.rmSync(file,{force:true});
    throw new Error('Export writing failed; no completed export.');
  }
}
async function main() {
  if (process.argv.length!==3) throw new Error('Use Export-UAGTesters.ps1 to prepare a private destination.');
  const snapshot=await readRegistry(process.env.UAG_BETA_EXPORT_TOKEN);
  const {files,summary}=planExport(snapshot);
  writeFiles(path.resolve(process.argv[2]),files);
  console.log(JSON.stringify(summary,null,2));
}
if(require.main===module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={readRegistry,parseRecord,planExport,csv,writeFiles,PREFIX,BASE,PLAY_VERSION,VALID_CONSENT};
