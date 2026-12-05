/**
 * 第二阶段界面冒烟测试：策略中心、自动化弹窗、公司股权/经理/用工面板。
 */
import { mkdir, writeFile } from 'node:fs/promises';
const port = Number(process.env.CDP_PORT ?? 9223);
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
await mkdir('shots', { recursive: true });
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const target = targets.find((item) => item.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const resolver = pending.get(message.id);
    if (resolver) {
      pending.delete(message.id);
      resolver(message.result);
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
  const id = ++nextId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(`shots/${name}`, Buffer.from(result.data, 'base64'));
}
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/?demo=1&seed=PHASE2-UI` });
await sleep(2400);
const initial = await ev(`(() => {
  const app = window.__CAPITAL_ERA__;
  return {
    state: Boolean(app.state),
    view: app.view,
    nav: [...document.querySelectorAll('.sidebar-nav a')].map(el => el.textContent.trim()),
    companies: Object.keys(app.state.world.companies).length,
    automation: app.state.player.automation.group.level,
    loans: app.state.world.loans.length,
    labor: Object.values(app.state.world.regions).every(r => r.labor && r.labor.employees >= 0),
    ownership: Object.values(app.state.world.companies).every(c => c.ownership && Object.keys(c.ownership).length > 0),
    trade: Object.values(app.state.world.countries).every(c => c.trade && Number.isFinite(c.trade.portCapacity)),
  };
})()`);
await ev(`window.__CAPITAL_ERA__.navigate('strategy')`);
await sleep(800);
const strategy = await ev(`({
  title: document.querySelector('.view h1')?.textContent,
  rules: document.querySelectorAll('.auto-rule').length,
  companies: document.querySelectorAll('.company-auto-row').length,
  inbox: document.querySelectorAll('.strategy-inbox__item').length,
})`);
await shot('phase2-strategy.png');
await ev(`document.querySelector('[data-action="open-auto-policy"]').click()`);
await sleep(350);
const policyModal = await ev(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  fields: document.querySelectorAll('.modal [data-modal-field]').length,
  error: document.querySelector('.modal .error')?.textContent ?? null,
})`);
await shot('phase2-policy.png');
await ev(`document.querySelector('[data-action="close-modal"]').click()`);
await sleep(250);
await ev(`document.querySelector('[data-action="open-auto-rule"]').click()`);
await sleep(350);
const ruleModal = await ev(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  metrics: document.querySelectorAll('[data-modal-field="metric"] option').length,
  actions: document.querySelectorAll('[data-modal-field="action"] option').length,
})`);
await shot('phase2-rule.png');
await ev(`document.querySelector('[data-action="close-modal"]').click()`);
await sleep(250);
await ev(`window.__CAPITAL_ERA__.navigate('companies')`);
await sleep(500);
await ev(`window.__CAPITAL_ERA__.openModal('company-detail', { companyId: Object.values(window.__CAPITAL_ERA__.state.world.companies).find(c => c.controllingGroupId !== window.__CAPITAL_ERA__.state.player.groupId).id })`);
await sleep(400);
const companyModal = await ev(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  ownership: document.querySelectorAll('.ownership-row').length,
  actions: document.querySelectorAll('.company-investment-box [data-action]').length,
  managerSection: Boolean(document.querySelector('.manager-strip')),
})`);
await shot('phase2-company.png');
await ev(`window.__CAPITAL_ERA__.navigate('finance')`);
await sleep(500);
const finance = await ev(`({
  title: document.querySelector('.view h1')?.textContent,
  bank: Boolean(document.querySelector('[data-action="open-loan"]')),
})`);
console.log(JSON.stringify({ initial, strategy, policyModal, ruleModal, companyModal, finance, errors }, null, 2));
ws.close();
