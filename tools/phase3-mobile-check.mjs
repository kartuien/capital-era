import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const shotsDir = path.resolve('shots');
await mkdir(shotsDir, { recursive: true });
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
});
const send = (method, params = {}) => new Promise((resolve) => {
  const requestId = ++id;
  pending.set(requestId, resolve);
  ws.send(JSON.stringify({ id: requestId, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(shotsDir, name), Buffer.from(result.data, 'base64'));
}
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE3-MOBILE&view=overview' });
await wait(2000);
const result = {};
for (const view of ['overview', 'world', 'investment', 'board', 'planning', 'companies']) {
  await evaluate(`window.__CAPITAL_ERA__.navigate(${JSON.stringify(view)})`);
  await wait(250);
  result[view] = await evaluate(`({ docWidth: document.documentElement.scrollWidth, viewport: innerWidth, title: document.querySelector('.topbar__title-row h1')?.textContent, navScroll: document.querySelector('.sidebar-nav')?.scrollWidth, navClient: document.querySelector('.sidebar-nav')?.clientWidth })`);
  await shot(`p3-mobile-${view}.png`);
}
await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(200);
await evaluate(`window.__CAPITAL_ERA__.openModal('company-detail', { companyId: window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].companyIds[0] })`);
await wait(300);
result.companyModal = await evaluate(`({ width: document.querySelector('.modal')?.getBoundingClientRect().width, viewport: innerWidth, title: document.querySelector('.modal__head h2')?.textContent })`);
await shot('p3-mobile-company.png');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1200);
result.wizard = await evaluate(`({ docWidth: document.documentElement.scrollWidth, viewport: innerWidth, title: document.querySelector('.wizard-step.is-active .wizard-step__copy strong')?.textContent })`);
await shot('p3-mobile-wizard.png');
console.log(JSON.stringify({ result, errors }, null, 2));
ws.close();
