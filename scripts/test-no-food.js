// Checks the "I don't want Food/Beverages" handling on IRCTC's passenger page.
//
//   node scripts/test-no-food.js
//
// Runs the real content script (chrome-extension/src/scripts/user-script.js) in
// jsdom, loads settings through a fake chrome.storage, then calls
// selectPreferences() on a passenger page with or without IRCTC's #noFood box
// and per-passenger Food Choice.
// Needs jsdom (installed with the React app's tooling).
'use strict';
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..');
const { JSDOM } = require(path.join(repo, 'node_modules/jsdom'));

const USER_SCRIPT = fs.readFileSync(path.join(repo, 'chrome-extension/src/scripts/user-script.js'), 'utf8')
  .replace(/^import[^\n]*\n/gm, '')
  .replace(/\nexecuteFunctions\(\);\s*$/, '\n');

const BASE = { mobileNumber: '', autoUpgradation: false, confirmberths: false, travelInsuranceOpted: 'no', masterData: false };

// A passenger row's Food Choice, as on trains that ask per passenger (e.g. Rajdhani).
// `noFoodOption: false` leaves out IRCTC's No Food option.
function foodSelect({ value, noFoodOption = true }) {
  const choices = [['', 'Select'], ['V', 'Veg'], ['N', 'Non Veg'], ...(noFoodOption ? [['D', 'No Food']] : [])];
  return `<app-passenger><select formcontrolname="passengerFoodChoice">${choices
    .map(([v, label]) => `<option value="${v}"${v === value ? ' selected' : ''}>${label}</option>`).join('')}</select></app-passenger>`;
}

// IRCTC's page: optional Food Choice per passenger, the optional No Food box,
// and the confirmation it opens when ticked.
function passengerPage({ box, checked, foodSelects }) {
  return `<app-passenger-input>${foodSelects.map(foodSelect).join('')}${box ? `<p-panel><input type="checkbox" formcontrolname="noFood" name="noFood" id="noFood"${checked ? ' checked' : ''}>
    <label for="noFood">I don't want Food/Beverages</label></p-panel>` : ''}</app-passenger-input>`;
}

async function run({ settings, box = true, checked = false, refuseTick = false, foodSelects = [], noOkButton = false, stuckDialog = false }) {
  const dom = new JSDOM(`<!doctype html><body>${passengerPage({ box, checked, foodSelects })}</body>`,
    { url: 'https://www.irctc.co.in/nget/booking/psgninput', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.Element.prototype.scrollIntoView = () => {};
  const doc = w.document;
  const state = { boxClicks: 0 };

  const input = doc.getElementById('noFood');
  if (input) {
    input.addEventListener('click', (event) => {
      state.boxClicks++;
      // IRCTC keeps the box unticked and shows no confirmation.
      if (refuseTick) { event.preventDefault(); return; }
      if (!input.checked) return;
      const dialog = doc.createElement('p-confirmdialog');
      dialog.innerHTML = `<div class="ui-confirmdialog"><p>You have opted not to take Food/Beverages.</p>${
        noOkButton ? '<button>Close</button>' : '<button>OK</button><button>Cancel</button>'}</div>`;
      // stuckDialog: OK does nothing, so the pop-up stays open.
      if (!stuckDialog) dialog.querySelector('button').addEventListener('click', () => w.setTimeout(() => dialog.remove(), 50));
      doc.body.appendChild(dialog);
    });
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
    isElementVisible = (el) => !!el && el.isConnected; // jsdom has no layout, as in simulate-booking.js
    window.__test = async () => { await getSettings(); await selectPreferences(); };`);

  const startedAt = Date.now();
  let error = null;
  try { await w.__test(); } catch (e) { error = e; }
  const result = {
    checked: input ? input.checked : null,
    dialogOpen: !!doc.querySelector('p-confirmdialog'),
    boxClicks: state.boxClicks,
    foods: Array.from(doc.querySelectorAll('select[formcontrolname="passengerFoodChoice"]')).map((s) => s.value),
    warnings: w.__steps.filter((s) => s[1] === 'warn').map((s) => s[2]),
    infos: w.__steps.filter((s) => s[1] === 'info').map((s) => s[2]),
    ms: Date.now() - startedAt,
    error,
  };
  w.close();
  return result;
}

const D = (name) => ({ name, age: '30', gender: 'M', foodChoice: 'D', isSelected: true });
const V = (name) => ({ name, age: '30', gender: 'M', foodChoice: 'V', isSelected: true });

const CASES = [
  {
    name: 'setting on, master list: ticks the box and confirms IRCTC\'s dialog',
    run: () => run({ settings: { ...BASE, noFood: true, masterData: true, passengerNames: [{ name: 'A', isSelected: true }], passengerList: [] } }),
    expect: (r) => r.checked === true && !r.dialogOpen && r.boxClicks === 1,
  },
  {
    name: 'setting on, box already ticked: leaves it ticked, no click',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A')] }, checked: true }),
    expect: (r) => r.checked === true && r.boxClicks === 0,
  },
  {
    name: 'setting on, train without any food options: returns quickly, logs that nothing changed',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A')] }, box: false }),
    expect: (r) => r.checked === null && r.ms < 500 && r.warnings.length === 0
      && r.infos.some((m) => /no food options/.test(m)),
  },
  {
    name: 'setting missing (old settings), mixed food choices: leaves the box unticked',
    run: () => run({ settings: { ...BASE, passengerList: [D('A'), V('B')] } }),
    expect: (r) => r.checked === false && r.boxClicks === 0,
  },
  {
    name: 'setting missing (old settings), every passenger No Food: ticks the box as before',
    run: () => run({ settings: { ...BASE, passengerList: [D('A'), D('B')] } }),
    expect: (r) => r.checked === true && !r.dialogOpen,
  },
  {
    name: 'setting on, IRCTC keeps the box unticked: warns in the booking log',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A')] }, refuseTick: true }),
    expect: (r) => r.checked === false && r.warnings.some((m) => /Food\/Beverages/.test(m)),
  },
  {
    name: 'setting missing (old settings), box already ticked, mixed food choices: never unticks it',
    run: () => run({ settings: { ...BASE, passengerList: [D('A'), V('B')] }, checked: true }),
    expect: (r) => r.checked === true && r.boxClicks === 0,
  },
  {
    name: 'setting on, train that asks per passenger: every Food Choice set to No Food',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A'), V('B')] }, box: false,
      foodSelects: [{ value: 'V' }, { value: 'N' }] }),
    expect: (r) => r.foods.join() === 'D,D' && r.warnings.length === 0
      && r.infos.some((m) => /set to No Food for every passenger/.test(m)),
  },
  {
    name: 'setting on, a Food Choice without a No Food option: warns, sets the rest',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A'), V('B')] }, box: false,
      foodSelects: [{ value: 'V' }, { value: 'V', noFoodOption: false }] }),
    expect: (r) => r.foods.join() === 'D,V' && r.warnings.some((m) => /no No Food option for 1 of 2/.test(m)),
  },
  {
    name: 'setting off, train that asks per passenger: Food Choice left as filled in, nothing logged',
    run: () => run({ settings: { ...BASE, noFood: false, passengerList: [V('A')] }, box: false,
      foodSelects: [{ value: 'V' }] }),
    expect: (r) => r.foods.join() === 'V' && r.warnings.length === 0 && r.infos.length === 0,
  },
  {
    name: 'setting on, IRCTC\'s pop-up has no OK button: warns in the booking log',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A')] }, noOkButton: true }),
    expect: (r) => r.checked === true && r.dialogOpen && r.warnings.some((m) => /OK button/.test(m)),
  },
  {
    name: 'setting on, IRCTC\'s pop-up stays open after OK: warns in the booking log',
    run: () => run({ settings: { ...BASE, noFood: true, passengerList: [V('A')] }, stuckDialog: true }),
    expect: (r) => r.checked === true && r.dialogOpen && r.warnings.some((m) => /didn't close after OK/.test(m)),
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
