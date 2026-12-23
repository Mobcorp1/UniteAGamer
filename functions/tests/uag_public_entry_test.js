'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const script = readFileSync(join(__dirname, '../../web/public-assets/entry.js'), 'utf-8');
test('public site never launches the unfinished app from old links or installed PWA', async () => {
  const paths = [
    '/#/trading-hub/arc-raiders/blueprints', '/?mode=verifyEmail&oobCode=example',
    '/?checkout=success', '/?app=arc#beta-signup', '/?creator=example', '/'
  ];
  for (const path of paths) {
    const navigations = [];
    const removedWorkers = [];
    const registration = (name) => ({
      active: {scriptURL: 'https://uniteagamer.com/' + name},
      unregister: () => { removedWorkers.push(name); return Promise.resolve(true); }
    });
    const navigator = {standalone: true, serviceWorker:{getRegistrations:async () => [
      registration('flutter_service_worker.js?version=1'),
      registration('firebase-messaging-sw.js')
    ]}};
    const location = {href: 'https://uniteagamer.com' + path, replace: (value) => navigations.push(value)};
    runInNewContext(script, {window:{location,navigator,matchMedia:()=>({matches:true})}, navigator, URL});
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(navigations, [], path);
    assert.deepEqual(removedWorkers, ['flutter_service_worker.js?version=1']);
  }
});
test('public page works when service workers are unavailable or inspection fails', async () => {
  assert.doesNotThrow(() => runInNewContext(script, {navigator: {}}));
  runInNewContext(script, {navigator: {serviceWorker:{getRegistrations:()=>Promise.reject(new Error('not permitted'))}}});
  await new Promise(resolve => setImmediate(resolve));
});
