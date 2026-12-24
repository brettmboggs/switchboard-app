// Live talk to type when the window has no speech service behind it: the mic
// turns off and the message says where it does work (Dec 24 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../public/js/voice.js', import.meta.url), 'utf8');
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';

function networkError({ inApp, userAgent }) {
  const said = [], on = new Set();
  let speech;
  class Speech { constructor() { speech = this; } start() {} stop() {} abort() {} }
  const ctx = {
    console, setTimeout, clearTimeout, IN_APP: inApp, openInBrowser() {}, S: { prefs: { voice: 'live' } },
    window: { webkitSpeechRecognition: Speech }, navigator: { userAgent, language: 'en-US' },
    store: { get: (k, d) => d, set() {} }, document: { addEventListener() {} }, addEventListener() {},
    $: () => ({ value: '', focus() {} }), toast: (msg, opts) => said.push({ msg, ...opts })
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx.btn = { dataset: { mic: 'x' }, classList: { add: (c) => on.add(c), remove: (c) => on.delete(c) } };
  vm.runInContext('startDictation(btn)', ctx);
  assert.ok(on.has('on'));
  speech.onerror({ error: 'network' });
  assert.ok(!on.has('on'), 'the mic is off again');
  assert.equal(said.length, 1);
  return said[0];
}

test('in the app\'s built-in window it offers the browser', () => {
  const t = networkError({ inApp: true, userAgent: CHROME + ' Edg/140.0.0.0' });
  assert.match(t.msg, /Google Chrome/);
  assert.equal(t.action.label, 'Open in browser');
});

test('in Chrome it says the speech service is out of reach; in Edge, to use Chrome', () => {
  const chrome = networkError({ inApp: false, userAgent: CHROME });
  assert.match(chrome.msg, /work networks block it/);
  assert.equal(chrome.action, undefined);
  assert.match(networkError({ inApp: false, userAgent: CHROME + ' Edg/140.0.0.0' }).msg, /open in Google Chrome/);
});
