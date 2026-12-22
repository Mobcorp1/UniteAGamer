'use strict';

const {participation,tables} = require('./uag_participation');
const crypto = require('node:crypto');

const APPS = Object.freeze({
  uag: 'Unite A Gamer',
  arc: 'UAG ARC Raiders Hub',
  gta: 'UAG GTA Hub',
});
const PLATFORMS = ['android', 'ios', 'web'];
const COLLECTIONS = Object.freeze({
  active: 'uag_website_beta_subscriptions',
  pending: 'uag_website_beta_pending',
  rates: 'uag_website_beta_rate_limits',
  receipts: 'uag_website_beta_delivery_receipts',
  campaigns: 'uag_website_beta_campaigns',
});
const CONSENT_VERSION = '2026-12-14-v1';
const PLAY_CONSENT_VERSION = '2026-12-16-play-v1';
const HOURS_48 = 48 * 60 * 60 * 1000;
const SITE = 'https://uniteagamer.com';
const ORIGINS = new Set([SITE, 'https://www.uniteagamer.com', 'https://unite-a-gamer.web.app', 'https://unite-a-gamer.firebaseapp.com']);
const HEX64 = /^[a-f0-9]{64}$/;
const ACCEPTED = 'Request received. If confirmation is needed, check your inbox and junk folder and use the most recent link. Previously confirmed preferences remain active until you confirm any changes.';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const token = () => crypto.randomBytes(32).toString('hex');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function normalizeEmail(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'Enter a valid email address.');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(email)
      || email.split('@')[0].length > 64 || email.includes('..') || email.split('@')[0].startsWith('.') || email.split('@')[0].endsWith('.')) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function choices(value, allowed, required) {
  if (!Array.isArray(value) || value.length > allowed.length || value.some(item => !allowed.includes(item))) {
    throw new HttpError(400, 'Choose from the available apps and platforms.');
  }
  const selected = allowed.filter(item => value.includes(item));
  if (required && !selected.length) throw new HttpError(400, 'Choose at least one app to test.');
  return selected;
}

function parseSignup(body = {}) {
  const email = normalizeEmail(body.email);
  const apps = choices(body.apps, Object.keys(APPS), true);
  const platforms = choices(body.platforms ?? [], PLATFORMS, false);
  if (body.consent !== true) throw new HttpError(400, 'Please agree to receive email updates for your selected apps.');
  const playAllowed = body.playTesterConsent === true && platforms.includes('android') && body.playConsentVersion === PLAY_CONSENT_VERSION;
  if (body.playTesterConsent === true && !playAllowed) throw new HttpError(400, 'Select Android and use the current Google Play consent form.');
  return {email, apps, platforms, ...(playAllowed ? {playTesterConsent:true,playConsentVersion:PLAY_CONSENT_VERSION} : {})};
}

function parseLink(body = {}) {
  if (typeof body.id !== 'string' || !HEX64.test(body.id) || typeof body.token !== 'string' || !HEX64.test(body.token)) {
    throw new HttpError(400, 'This link is incomplete or invalid. Please return to beta registration.');
  }
  return {id:body.id, token:body.token};
}

function link(action, id, key) {
  return SITE + '/beta-preferences.html#' + action + '=' + id + '.' + key;
}

async function sendResend({apiKey, from, to, subject, text, idempotencyKey}) {
  if (!apiKey || !from) throw new Error('Email delivery is not configured');
  const headers = {'Authorization': 'Bearer ' + apiKey, 'Content-Type': 'application/json'};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const response = await fetch('https://api.resend.com/emails', {
    method:'POST', headers, signal:AbortSignal.timeout(15000),
    body:JSON.stringify({from,to:[to],subject,text,reply_to:'contact@mobcorp.co.uk'}),
  });
  if (!response.ok) throw new Error('Email delivery failed (HTTP ' + response.status + ')');
  const result = await response.json();
  if (!result.id) throw new Error('Email delivery acknowledgement missing');
  return result.id;
}

function ref(db, collection, id) { return db.collection(collection).doc(id); }

// Legacy records granted Play consent for their then-selected apps only.
function playApps(record) {
  if (!record || record.playTesterConsent !== true || record.playConsentVersion !== PLAY_CONSENT_VERSION || !record.platforms?.includes('android')) return [];
  return (record.playApps ?? record.apps ?? []).filter(id => record.apps?.includes(id));
}
const union = (a,b) => [...new Set([...(a ?? []), ...(b ?? [])])];
const covers = (a,b) => b.every(value => (a ?? []).includes(value));

function registrationService({db, sendMail, rateSecret, now = Date.now}) {
  async function signup(body, ip) {
    if (typeof body?.website === 'string' && body.website.trim()) return ACCEPTED;
    const data = parseSignup(body);
    const id = hash(data.email);
    const verification = token();
    const timestamp = now();
    const pendingRef = ref(db, COLLECTIONS.pending, id);
    const activeRef = ref(db, COLLECTIONS.active, id);
    const ipId = crypto.createHmac('sha256', rateSecret()).update(String(ip || 'unknown')).digest('hex');
    const bucket = Math.floor(timestamp / 3600000);
    const ipRef = ref(db, COLLECTIONS.rates, 'ip-' + ipId + '-' + bucket);
    const emailRef = ref(db, COLLECTIONS.rates, 'email-' + id + '-' + bucket);
    const send = await db.runTransaction(async tx => {
      const [p, a, ipRate, emailRate] = await Promise.all([tx.get(pendingRef),tx.get(activeRef),tx.get(ipRef),tx.get(emailRef)]);
      const ipCount = ipRate.data()?.count || 0;
      const emailCount = emailRate.data()?.count || 0;
      if (ipCount >= 25) throw new HttpError(429, 'Too many requests. Please try again in a little while.');
      const active = a.data();
      if (active && active.consentVersion === CONSENT_VERSION &&
          covers(active.apps,data.apps) && covers(active.platforms,data.platforms) &&
          (!data.playTesterConsent || covers(playApps(active),data.apps))) {
        tx.set(ipRef,{count:ipCount+1,expiresAt:timestamp+2*3600000});
        return false;
      }
      if (p.exists && timestamp - p.data().requestedAt < 60000) {
        if (p.data().delivery === 'failed') throw new HttpError(503, 'We could not send the confirmation email right now. Please try again in a minute.');
        return false;
      }
      if (emailCount >= 4) {
        if (p.data()?.delivery === 'failed') throw new HttpError(429, 'Too many email attempts. Please try again later.');
        return false;
      }
      tx.set(ipRef,{count:ipCount+1,expiresAt:timestamp+2*3600000});
      tx.set(emailRef,{count:emailCount+1,expiresAt:timestamp+2*3600000});
      tx.set(pendingRef,{...data, tokenHash:hash(verification), requestedAt:timestamp, expiresAt:timestamp+HOURS_48, consentVersion:CONSENT_VERSION, delivery:'pending'});
      return true;
    });
    if (!send) return ACCEPTED;
    try {
      await sendMail({
        to:data.email, subject:'Confirm your Unite A Gamer beta registration',
        text:'Thanks for your interest in testing Unite A Gamer!\n\nSelected apps:\n' + data.apps.map(id => '• ' + APPS[id]).join('\n') +
          (data.playTesterConsent ? '\n\nYou also agreed to be added to Google Play tester lists for your selected apps.' : '') +
          '\n\nConfirm your email and preferences here:\n' + link('confirm',id,verification) +
          '\n\nThis link expires after 48 hours. If you did not request this, ignore this email; no subscription will be activated.\n\nUnite A Gamer · MobCorp Limited',
        idempotencyKey:'uag-beta-confirm-' + hash(verification),
      });
    } catch (_) {
      // A provider timeout can mean an email was accepted. Retain the valid link,
      // but let the visitor retry after the short cooldown instead of claiming success.
      await db.runTransaction(async tx => {
        const record = await tx.get(pendingRef);
        if (record.exists && record.data().tokenHash === hash(verification)) tx.set(pendingRef,{...record.data(),delivery:'failed'});
      });
      throw new HttpError(503, 'We could not send the confirmation email right now. Please try again in a minute.');
    }
    await db.runTransaction(async tx => {
      const record = await tx.get(pendingRef);
      if (record.exists && record.data().tokenHash === hash(verification)) tx.set(pendingRef,{...record.data(),delivery:'sent'});
    });
    return ACCEPTED;
  }

  async function confirm(body) {
    const {id,token:verification} = parseLink(body);
    const timestamp = now();
    const pendingRef = ref(db,COLLECTIONS.pending,id);
    const activeRef = ref(db,COLLECTIONS.active,id);
    return db.runTransaction(async tx => {
      const [p,a] = await Promise.all([tx.get(pendingRef),tx.get(activeRef)]);
      if (a.exists && a.data().lastConfirmationHash === hash(verification)) return 'Your email and app choices are already confirmed.';
      if (!p.exists) {
        throw new HttpError(400,'This verification link has expired or is no longer valid. Please register again.');
      }
      const pending = p.data();
      if (pending.expiresAt <= timestamp || pending.tokenHash !== hash(verification)) {
        throw new HttpError(400,'This verification link has expired or is no longer valid. Please register again.');
      }
      const active = a.data();
      const apps = Object.keys(APPS).filter(id => union(active?.apps,pending.apps).includes(id));
      const platforms = PLATFORMS.filter(id => union(active?.platforms,pending.platforms).includes(id));
      const granted = union(playApps(active),playApps(pending));
      tx.set(activeRef,{
        ...active,
        email:pending.email, apps, platforms,
        consentVersion:pending.consentVersion, consentRequestedAt:pending.requestedAt,
        playTesterConsent:granted.length > 0, playConsentVersion:granted.length ? PLAY_CONSENT_VERSION : null, playApps:granted,
        confirmedAt:timestamp, firstConfirmedAt:active?.firstConfirmedAt ?? timestamp,
        unsubscribeToken:active?.unsubscribeToken || token(), lastConfirmationHash:hash(verification),
      });
      tx.delete(pendingRef);
      return 'You’re on the list! We will email you when beta invitations, testing news or launch updates are available for your chosen apps.';
    });
  }

  async function unsubscribe(body) {
    const {id,token:unsubscribeToken} = parseLink(body);
    const activeRef = ref(db,COLLECTIONS.active,id);
    const pendingRef = ref(db,COLLECTIONS.pending,id);
    return db.runTransaction(async tx => {
      const active = await tx.get(activeRef);
      if (active.exists && active.data().unsubscribeToken !== unsubscribeToken) {
        throw new HttpError(400,'This unsubscribe link is no longer valid. Use the link from your most recent email.');
      }
      if (active.exists) {
        tx.delete(activeRef);
        tx.delete(pendingRef);
      }
      return 'You are unsubscribed from all Unite A Gamer beta and launch emails.';
    });
  }
  return {signup,confirm,unsubscribe,...participation({db,now,sendMail,rateSecret,normalizeEmail,hash,HttpError,COLLECTIONS})};
}

function buildHandler(service) {
  return async (req,res) => {
    res.set('Cache-Control','no-store');
    res.set('X-Content-Type-Options','nosniff');
    if (req.method !== 'POST') return res.status(405).json({ok:false,message:'Use the website form to make a request.'});
    if (!ORIGINS.has(req.get('origin'))) return res.status(403).json({ok:false,message:'Please use the Unite A Gamer website.'});
    if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body) || (req.rawBody?.length || 0)>8192) {
      return res.status(400).json({ok:false,message:'Invalid registration request.'});
    }
    const action = req.path.replace(/\/$/,'').split('/').pop();
    if (!['signup','confirm','unsubscribe','request','preview','enter','desk'].includes(action)) return res.status(404).json({ok:false,message:'Unknown request.'});
    try {
      const message = await service[action](req.body,req.ip);
      return res.status(200).json(typeof message==='string'?{ok:true,message}:{ok:true,data:message});
    } catch (error) {
      // Never log request bodies, emails, tokens or provider errors.
      if (!(error instanceof HttpError)) console.error('UAG beta registration: internal request failure');
      return res.status(error.status || 500).json({ok:false,message:error instanceof HttpError ? error.message : 'We could not complete your request. Please try again shortly.'});
    }
  };
}

async function cleanExpired(db, timestamp = Date.now()) {
  for (const collection of [COLLECTIONS.pending,COLLECTIONS.rates,tables.sessions,tables.requests]) {
    // Bound each scheduled invocation, with a transaction per record so an
    // expired document refreshed by a new signup is never deleted by cleanup.
    const expired = await db.collection(collection).where('expiresAt','<=',timestamp).limit(400).get();
    for (const snapshot of expired.docs) await db.runTransaction(async tx => {
      const current = await tx.get(snapshot.ref);
      if (current.exists && current.data().expiresAt <= timestamp) tx.delete(snapshot.ref);
    });
  }
}

module.exports = {APPS,PLATFORMS,COLLECTIONS,CONSENT_VERSION,PLAY_CONSENT_VERSION,hash,link,sendResend,parseSignup,parseLink,registrationService,buildHandler,cleanExpired};
