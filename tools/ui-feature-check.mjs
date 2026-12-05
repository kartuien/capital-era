/**
 * 浏览器验收：期货、融资收购、建企弹窗、区域投资、存档。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const port = Number(process.env.CDP_PORT ?? 9223);
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
await mkdir('shots', { recursive: true });
const errors = [];
let nextId = 1;
const pending = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  return targets.find((item) => item.type === 'page' && item.url.startsWith(BASE)) ??
    targets.find((item) => item.type === 'page' && item.url === 'about:blank') ??
    targets.find((item) => item.type === 'page');
}
const target = await pageTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const resolver = pending.get(message.id);
    if (resolver) {
      pending.delete(message.id);
      resolver(message);
    }
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map((arg) => arg.description ?? arg.value).join(' '));
  }
});
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, (message) => (message.error ? reject(new Error(message.error.message)) : resolve(message.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join('shots', name), Buffer.from(result.data, 'base64'));
}
await send('Runtime.enable');
await send('Page.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/?demo=1&preset=sandbox&seed=FEATURE-TEST` });
await sleep(1800);

await evaluate(`window.__CAPITAL_ERA__.navigate('finance')`);
await sleep(400);
await shot('feature-01-finance-futures.png');
const futuresBefore = await evaluate(`(() => {
  const app = window.__CAPITAL_ERA__;
  return {
    cards: document.querySelectorAll('.futures-card').length,
    openButtons: document.querySelectorAll('[data-action="open-futures"]').length,
    futures: Object.keys(app.state.world.futures ?? {}).length,
    properties: document.querySelectorAll('.property-market').length,
  };
})()`);

// 开仓
await evaluate(`document.querySelector('[data-action="open-futures"]').click()`);
await sleep(300);
await shot('feature-02-futures-modal.png');
const modalState = await evaluate(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  submit: Boolean(document.querySelector('[data-action="submit-futures"]')),
  margin: document.querySelector('.acquisition-summary strong')?.textContent,
})`);
const cashBeforeFutures = await evaluate(`window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash`);
if (modalState.submit) {
  await evaluate(`document.querySelector('[data-action="submit-futures"]').click()`);
  await sleep(500);
}
const futuresAfterOpen = await evaluate(`(() => {
  const app = window.__CAPITAL_ERA__;
  return {
    positions: app.state.player.holdings.futures.length,
    cash: app.state.world.groups[app.state.player.groupId].cash,
    rows: document.querySelectorAll('.futures-position-wrap tbody tr').length,
  };
})()`);
await shot('feature-03-futures-open.png');
// 平仓
const closeButton = await evaluate(`Boolean(document.querySelector('[data-action="close-futures"]'))`);
if (closeButton) {
  await evaluate(`document.querySelector('[data-action="close-futures"]').click()`);
  await sleep(450);
}
const futuresAfterClose = await evaluate(`({
  positions: window.__CAPITAL_ERA__.state.player.holdings.futures.length,
  cash: window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash,
})`);
await shot('feature-04-futures-closed.png');

// 建企弹窗
await evaluate(`(() => { const app = window.__CAPITAL_ERA__; app.navigate('companies'); app.openBuildModal({ countryId: 'zhuzhu', industryId: 'food' }); })()`);
await sleep(350);
await shot('feature-05-build-modal.png');
const buildModal = await evaluate(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  cost: document.querySelector('.modal-estimate-card--dark > strong')?.textContent,
  regionOptions: document.querySelectorAll('[data-modal-field="regionId"] option').length,
  submit: Boolean(document.querySelector('[data-action="submit-build-company"]')),
})`);
const cashBeforeBuild = await evaluate(`window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash`);
await evaluate(`document.querySelector('[data-action="submit-build-company"]').click()`);
await sleep(500);
const buildAfter = await evaluate(`(() => {
  const app = window.__CAPITAL_ERA__;
  const group = app.state.world.groups[app.state.player.groupId];
  return { cash: group.cash, projects: group.projects.length };
})()`);
await shot('feature-06-after-build.png');

// 区域投资
await evaluate(`window.__CAPITAL_ERA__.navigate('world')`);
await sleep(300);
await evaluate(`window.__CAPITAL_ERA__.openModal('region-invest', { regionId: 'tangyuan-central', form: { regionId: 'tangyuan-central', kind: 'infrastructure', amount: 3 } })`);
await sleep(300);
await shot('feature-07-region-invest-modal.png');
const regionSubmit = await evaluate(`Boolean(document.querySelector('[data-action="submit-region-invest"]'))`);
if (regionSubmit) {
  await evaluate(`document.querySelector('[data-action="submit-region-invest"]').click()`);
  await sleep(400);
}
const regionAfter = await evaluate(`({
  cash: window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash,
  actions: window.__CAPITAL_ERA__.state.player.actions.length,
})`);

// 保存与读取
await evaluate(`window.__CAPITAL_ERA__.saveCurrent()`);
await sleep(250);
const saved = await evaluate(`JSON.parse(localStorage.getItem('capital-era.save-index.v1') ?? '[]').length`);
await shot('feature-08-after-actions.png');

console.log(JSON.stringify({
  futuresBefore,
  modalState,
  cashBeforeFutures,
  futuresAfterOpen,
  futuresAfterClose,
  buildModal,
  cashBeforeBuild,
  buildAfter,
  regionAfter,
  saved,
  errors,
}, null, 2));
ws.close();
