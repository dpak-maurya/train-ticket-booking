// Checks the optional Preferred Coach handling on IRCTC's passenger page.
//
//   node scripts/test-preferred-coach.js
//
// Runs the real content script (chrome-extension/src/scripts/user-script.js) in
// jsdom, loads settings through a fake chrome.storage, then calls
// selectPreferences() on a passenger page with or without a coach input.
'use strict';
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..');
const { JSDOM } = require(path.join(repo, 'node_modules/jsdom'));

const USER_SCRIPT = fs.readFileSync(path.join(repo, 'chrome-extension/src/scripts/user-script.js'), 'utf8')
  .replace(/^import[^\n]*\n/gm, '')
  .replace(/\nexecuteFunctions\(\);\s*$/, '\n');

const BASE = { mobileNumber: '', autoUpgradation: false, confirmberths: false, noFood: false, travelInsuranceOpted: 'no', masterData: false };

function passengerPage({ field = 'formcontrolname', disabled = false, readOnly = false }) {
  if (!field) return '<app-passenger-input></app-passenger-input>';
  const attr = field === 'id' ? 'id="coachId"' : 'formcontrolname="coachId"';
  return `<app-passenger-input><input type="text" ${attr}${disabled ? ' disabled' : ''}${readOnly ? ' readonly' : ''}></app-passenger-input>`;
}

async function run({ settings, field = 'formcontrolname', disabled = false, readOnly = false, refuseValue = false }) {
  const dom = new JSDOM(`<!doctype html><body>${passengerPage({ field, disabled, readOnly })}</body>`,
    { url: 'https://www.irctc.co.in/nget/booking/psgninput', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.Element.prototype.scrollIntoView = () => {};
  const doc = w.document;
  const events = [];

  const input = doc.querySelector('input');
  if (input) {
    for (const ev of ['input', 'change', 'blur']) {
      input.addEventListener(ev, () => {
        events.push(ev);
        if (refuseValue && ev === 'input') input.value = '';
      });
    }
  }

  const stubs = `
    const Logger = { enable() {}, disable() {}, info() {}, warn() {}, error() {} };
    const extractTextFromImage = async () => '';
    window.__steps = [];
    const logStep = (...args) => { window.__steps.push(args); }; const startRun = async () => {}; const resumeLatestRun = async () => null;
    const markTime = () => {}; const setResult = () => {}; const endRun = async () => {}; const flushRun = async () => {};
    const currentStage = () => ''; const watchIrctcResponses = () => {}; const recordMessage = () => {};
    const failureSince = () => null; const isBlocked = () => false; const markBlocked = () => {};
    const setControl = () => {}; const notify = () => {};
    const __store = ${JSON.stringify({ tatkalTicketBookingFormData: settings })};
    const chrome = {
      storage: { local: {
        get(key, cb) { const out = {}; for (const k of [].concat(key)) if (k in __store) out[k] = JSON.parse(JSON.stringify(__store[k])); cb(out); },
        set(obj, cb) { Object.assign(__store, obj); if (cb) cb(); },
      }, onChanged: { addListener() {} } },
      runtime: { lastError: undefined, getManifest: () => ({ version: 'test' }), sendMessage(m, cb) { if (cb) cb(); } },
    };`;
  w.eval(stubs + USER_SCRIPT + `
    isElementVisible = (el) => !!el && el.isConnected;
    window.__test = async () => { await getSettings(); await selectPreferences(); };`);

  let error = null;
  try { await w.__test(); } catch (e) { error = e; }
  const result = {
    value: input ? input.value : null,
    events,
    warnings: w.__steps.filter((s) => s[1] === 'warn').map((s) => s[2]),
    infos: w.__steps.filter((s) => s[1] === 'info').map((s) => s[2]),
    error,
  };
  w.close();
  return result;
}

const CASES = [
  {
    name: 'setting blank: leaves the coach field untouched and logs nothing',
    run: () => run({ settings: { ...BASE, preferredCoach: '' } }),
    expect: (r) => r.value === '' && r.events.length === 0 && r.warnings.length === 0 && r.infos.length === 0,
  },
  {
    name: 'setting lowercase with spaces: trims, uppercases, fills formcontrolname="coachId" and dispatches events',
    run: () => run({ settings: { ...BASE, preferredCoach: ' b2 ' } }),
    expect: (r) => r.value === 'B2' && r.events.includes('input') && r.events.includes('change') && r.events.includes('blur')
      && r.warnings.length === 0 && r.infos.some((m) => /Preferred coach set to "B2"/.test(m)),
  },
  {
    name: 'fallback id="coachId" input: fills cleanly',
    run: () => run({ settings: { ...BASE, preferredCoach: 'A1' }, field: 'id' }),
    expect: (r) => r.value === 'A1' && r.warnings.length === 0 && r.infos.some((m) => /"A1"/.test(m)),
  },
  {
    name: 'field absent on this train: logs info and skips without warning',
    run: () => run({ settings: { ...BASE, preferredCoach: 'S4' }, field: null }),
    expect: (r) => r.value === null && r.warnings.length === 0 && r.infos.some((m) => /skipped/.test(m)),
  },
  {
    name: 'field disabled: leaves untouched and logs warning',
    run: () => run({ settings: { ...BASE, preferredCoach: 'B3' }, disabled: true }),
    expect: (r) => r.value === '' && r.warnings.some((m) => /disabled or read-only/.test(m)),
  },
  {
    name: 'field refuses value: logs warning',
    run: () => run({ settings: { ...BASE, preferredCoach: 'B4' }, refuseValue: true }),
    expect: (r) => r.value === '' && r.warnings.some((m) => /Couldn't set preferred coach/.test(m)),
  },
];

(async () => {
  let failed = 0;
  for (const c of CASES) {
    const r = await c.run();
    const pass = !r.error && c.expect(r);
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.name}${pass ? '' : `  ${JSON.stringify({ ...r, error: r.error && r.error.message })}`}`);
  }
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
