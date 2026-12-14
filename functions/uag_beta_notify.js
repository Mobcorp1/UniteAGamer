'use strict';

// Owner-only operational sender. Uses Application Default Credentials; there is
// no public mailing endpoint. Dry-run is the default, and never exposes emails.
const fs = require('node:fs');
const {parseArgs} = require('node:util');
const admin = require('firebase-admin');
const {APPS,PLATFORMS,COLLECTIONS,hash,link,sendResend} = require('./uag_beta_registration');

const {values:args} = parseArgs({options:{
  app:{type:'string'}, platform:{type:'string'}, campaign:{type:'string'}, subject:{type:'string'},
  body:{type:'string'}, send:{type:'boolean',default:false}, help:{type:'boolean',default:false},
}});
const usage = 'node uag_beta_notify.js --app uag|arc|gta [--platform android|ios|web] [--campaign unique-id --subject "Email subject" --body path-to-message.txt --send]';
if (args.help) { console.log(usage); process.exit(0); }

async function main() {
  if (!Object.hasOwn(APPS,args.app || '') || (args.platform && !PLATFORMS.includes(args.platform))) throw new Error(usage);
  if (args.send && (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(args.campaign || '') ||
      !args.subject?.trim() || /[\r\n]/.test(args.subject) || args.subject.length > 160 || !args.body)) {
    throw new Error('Sending requires a unique campaign ID, valid subject, and a text body file. ' + usage);
  }
  const text = args.body ? fs.readFileSync(args.body,'utf8').trim() : '';
  if (args.send && (!text || text.length > 20000)) throw new Error('The message body must be between 1 and 20,000 characters.');
  const apiKey = process.env.UAG_BETA_RESEND_API_KEY;
  if (args.send && !apiKey) throw new Error('UAG_BETA_RESEND_API_KEY is not configured in the local environment.');
  if (!admin.apps.length) admin.initializeApp({projectId:'unite-a-gamer'});
  const db = admin.firestore();
  const eligible = db.collection(COLLECTIONS.active).where('apps','array-contains',args.app);
  const stats = {eligible:0, sent:0, alreadySent:0, failed:0, withdrawn:0, uncertain:0};
  const contentHash = hash(args.app + '\0' + (args.platform || '') + '\0' + (args.subject || '') + '\0' + text);
  if (args.send) {
    const campaign = db.collection(COLLECTIONS.campaigns).doc(hash(args.campaign));
    await db.runTransaction(async tx => {
      const prior=await tx.get(campaign);
      if (prior.exists && prior.data().contentHash !== contentHash) throw new Error('Campaign ID reused for different content or audience. Choose a new ID.');
      if (!prior.exists) tx.set(campaign,{app:args.app,platform:args.platform || null,contentHash,createdAt:Date.now()});
    });
  }
  const selected = data => data.apps.includes(args.app) && (!args.platform || data.platforms.includes(args.platform));
  for await (const doc of eligible.stream()) {
    if (!selected(doc.data())) continue;
    stats.eligible++;
    if (!args.send) continue;
    const receipt = db.collection(COLLECTIONS.receipts).doc(hash(args.campaign+'\0'+doc.id));
    const reservation = await db.runTransaction(async tx => {
      const [fresh,prior] = await Promise.all([tx.get(doc.ref),tx.get(receipt)]);
      if (!fresh.exists || !selected(fresh.data())) return {state:'withdrawn'};
      const old = prior.data();
      if (old && old.contentHash !== contentHash) throw new Error('Campaign ID reused for different content. Choose a new ID.');
      if (old?.state === 'sent') return {state:'alreadySent'};
      // Resend deduplicates idempotency keys for 24h. Never auto-resend a
      // reservation older than that, because delivery may already have occurred.
      if (old && Date.now()-old.reservedAt >= 23*3600000) return {state:'uncertain'};
      tx.set(receipt,{campaign:args.campaign,app:args.app,contentHash,state:'reserved',reservedAt:old?.reservedAt || Date.now()});
      return {state:'ready',subscriber:fresh.data()};
    });
    if (reservation.state !== 'ready') {stats[reservation.state]++;continue;}
    const subscriber = reservation.subscriber;
    // Check again immediately before contacting the provider.
    const current = await doc.ref.get();
    if (!current.exists || !selected(current.data()) || current.data().unsubscribeToken !== subscriber.unsubscribeToken) {
      stats.withdrawn++; continue;
    }
    try {
      const providerId = await sendResend({
        apiKey, from:'Unite A Gamer <contact@mobcorp.co.uk>', to:subscriber.email,
        subject:args.subject,
        text:text+'\n\nYou received this because you confirmed email updates for '+APPS[args.app]+'.\nUnsubscribe from all UAG beta emails: '+link('unsubscribe',doc.id,subscriber.unsubscribeToken)+'\n\nUnite A Gamer · MobCorp Limited',
        idempotencyKey:'uag-beta-campaign-'+receipt.id,
      });
      await receipt.set({state:'sent',providerId,sentAt:Date.now()},{merge:true});
      stats.sent++;
    } catch (_) { stats.failed++; }
  }
  console.log(JSON.stringify({app:APPS[args.app],platform:args.platform || 'any',mode:args.send?'send':'dry-run',...stats},null,2));
  if (stats.failed || stats.uncertain) process.exitCode=1;
}
main().catch(error => { console.error('Beta notification operation failed: '+error.message); process.exitCode=1; });
