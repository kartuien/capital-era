const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const target = targets.find((item) => item.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message.result);
    pending.delete(message.id);
  }
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text);
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
});
const send = (method, params = {}) => new Promise((resolve) => {
  const requestId = ++id;
  pending.set(requestId, resolve);
  ws.send(JSON.stringify({ id: requestId, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE3-ACTIONS&view=investment' });
await wait(2000);
const result = {};
// Investment tabs
await evaluate(`document.querySelector('[data-action="investment-tab"][data-tab="acquisitions"]')?.click()`);
await wait(250);
result.acquisitionRows = await evaluate(`document.querySelectorAll('.acquisition-row').length`);
await evaluate(`document.querySelector('[data-action="investment-tab"][data-tab="startups"]')?.click()`);
await wait(250);
result.startupCards = await evaluate(`document.querySelectorAll('.startup-card').length`);
await evaluate(`document.querySelector('[data-action="investment-tab"][data-tab="bonds"]')?.click()`);
await wait(250);
result.bondCards = await evaluate(`document.querySelectorAll('.bond-card').length`);
await evaluate(`document.querySelector('[data-action="investment-tab"][data-tab="stocks"]')?.click()`);
await wait(250);
const beforeRows = await evaluate(`document.querySelectorAll('.investment-row').length`);
await evaluate(`(() => { const node = document.querySelector('[data-investment-filter="country"]'); node.value = 'tangyuan'; node.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wait(250);
result.investmentFilter = { before: beforeRows, after: await evaluate(`document.querySelectorAll('.investment-row').length`) };

// Map layers
await evaluate(`window.__CAPITAL_ERA__.navigate('world')`);
await wait(300);
await evaluate(`document.querySelector('[data-action="set-map-layer"][data-layer="opportunity"]')?.click()`);
await wait(250);
result.mapLayer = await evaluate(`({ active: document.querySelector('.map-layer-chip.is-active')?.dataset.layer, zones: document.querySelectorAll('.map-region__zone').length })`);

// Regions filter
await evaluate(`window.__CAPITAL_ERA__.navigate('regions')`);
await wait(250);
const beforeRegions = await evaluate(`document.querySelectorAll('.region-control-card').length`);
await evaluate(`document.querySelector('[data-action="region-filter"][data-country="tangyuan"]')?.click()`);
await wait(250);
result.regionFilter = { before: beforeRegions, after: await evaluate(`document.querySelectorAll('.region-control-card').length`) };

// Board director replacement
await evaluate(`window.__CAPITAL_ERA__.navigate('board')`);
await wait(250);
const beforeDirector = await evaluate(`window.__CAPITAL_ERA__.state.player.board.directors.find(d => d.roleId === 'finance')?.name`);
await evaluate(`document.querySelector('[data-action="open-director"][data-role-id="finance"]')?.click()`);
await wait(250);
result.directorModal = await evaluate(`({ title: document.querySelector('.modal__head h2')?.textContent, candidates: document.querySelectorAll('.director-candidate').length })`);
await evaluate(`document.querySelector('.director-candidate:nth-child(2)')?.click()`);
await wait(150);
await evaluate(`document.querySelector('[data-action="submit-director"]')?.click()`);
await wait(500);
const afterDirector = await evaluate(`window.__CAPITAL_ERA__.state.player.board.directors.find(d => d.roleId === 'finance')?.name`);
result.directorChange = { before: beforeDirector, after: afterDirector };

// Strategy plan save
await evaluate(`window.__CAPITAL_ERA__.navigate('planning')`);
await wait(250);
await evaluate(`document.querySelector('[data-action="open-strategy-plan"]')?.click()`);
await wait(250);
result.planModal = await evaluate(`({ title: document.querySelector('.modal__head h2')?.textContent, fields: document.querySelectorAll('[data-modal-field]').length })`);
await evaluate(`(() => { const input = document.querySelector('[data-modal-field="netWorth"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '333'); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await evaluate(`document.querySelector('[data-action="submit-strategy-plan"]')?.click()`);
await wait(400);
result.planTarget = await evaluate(`window.__CAPITAL_ERA__.state.player.strategyPlan.targets.netWorth`);

// Bulk template
await evaluate(`window.__CAPITAL_ERA__.navigate('companies')`);
await wait(250);
const beforeTemplate = await evaluate(`window.__CAPITAL_ERA__.state.player.automation.companies[window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].companyIds[0]]?.templateId`);
await evaluate(`document.querySelector('[data-action="bulk-auto-template"]')?.click()`);
await wait(250);
result.bulkModal = await evaluate(`Boolean(document.querySelector('[data-modal="bulk-template"]'))`);
await evaluate(`document.querySelector('[data-action="submit-bulk-template"]')?.click()`);
await wait(500);
const afterTemplate = await evaluate(`window.__CAPITAL_ERA__.state.player.automation.companies[window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].companyIds[0]]?.templateId`);
result.bulkTemplate = { before: beforeTemplate, after: afterTemplate };

// Company filter
await evaluate(`window.__CAPITAL_ERA__.navigate('companies')`);
await wait(250);
const cardCount = await evaluate(`document.querySelectorAll('.company-card').length`);
await evaluate(`(() => { const node = document.querySelector('[data-company-filter="profitability"]'); node.value = 'loss'; node.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await wait(250);
result.companyFilter = { before: cardCount, after: await evaluate(`document.querySelectorAll('.company-card').length`) };

// Events monthly report
await evaluate(`window.__CAPITAL_ERA__.navigate('events')`);
await wait(250);
result.monthlyReport = await evaluate(`({ report: Boolean(document.querySelector('.monthly-report')), daily: Boolean(document.querySelector('.daily-brief')), metrics: document.querySelectorAll('.monthly-report__metrics > div').length })`);

console.log(JSON.stringify({ result, errors }, null, 2));
ws.close();
