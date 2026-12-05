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
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE3-SMOKE&view=overview' });
await wait(2200);
const summary = await evaluate(`({
  title: document.title,
  view: window.__CAPITAL_ERA__?.view,
  nav: [...document.querySelectorAll('.sidebar-nav__item')].map((node) => node.textContent.trim()),
  topbar: [...document.querySelectorAll('.topbar-metric')].map((node) => node.textContent.trim()),
  hero: Boolean(document.querySelector('.hero-console')),
  assets: Boolean(document.querySelector('.dashboard-assets')),
  approvals: Boolean(document.querySelector('.dashboard-approvals')),
})`);
const views = ['overview', 'world', 'companies', 'investment', 'finance', 'regions', 'planning', 'strategy', 'board', 'relations', 'research', 'events', 'missions', 'settings'];
const results = [];
for (const view of views) {
  await evaluate(`window.__CAPITAL_ERA__.navigate(${JSON.stringify(view)})`);
  await wait(180);
  results.push({
    view,
    title: await evaluate(`document.querySelector('.topbar__title-row h1')?.textContent`),
    panels: await evaluate(`document.querySelectorAll('.panel').length`),
    text: (await evaluate(`document.querySelector('#view-scroll')?.innerText?.slice(0, 50)`)) ?? '',
  });
}
console.log(JSON.stringify({ summary, results, errors }, null, 2));
ws.close();
