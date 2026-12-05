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
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1400);
await evaluate(`document.querySelector('[data-action="wizard-play-style"][data-style="minimal"]')?.click()`);
await wait(250);
await evaluate(`document.querySelector('input[data-field="basic.guideMode"]')?.click()`);
await wait(250);
for (let step = 0; step < 12; step += 1) {
  if (step === 1) await evaluate(`document.querySelector('[data-action="wizard-country"][data-country-id="zhuzhu"]')?.click()`);
  if (step === 2) {
    await evaluate(`(() => { const input = document.querySelector('[data-field="basic.groupName"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '测试极简控股'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  if (step === 3) await evaluate(`document.querySelector('[data-action="wizard-start-size"][data-size="medium"]')?.click()`);
  await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
  await wait(step === 10 ? 800 : 220);
}
const before = await evaluate(`({
  config: { minimal: window.__CAPITAL_ERA__.wizard?.config.basic.minimalMode, guide: window.__CAPITAL_ERA__.wizard?.config.basic.guideMode },
  start: Boolean(document.querySelector('[data-action="start-world"]')),
})`);
await evaluate(`document.querySelector('[data-action="start-world"]')?.click()`);
await wait(1800);
const game = await evaluate(`({
  title: document.querySelector('.topbar__title-row h1')?.textContent,
  minimal: window.__CAPITAL_ERA__.state.config.basic.minimalMode,
  guideActive: window.__CAPITAL_ERA__.state.player.guide?.active,
  nav: document.querySelectorAll('.sidebar-nav__item').length,
  guide: Boolean(document.querySelector('.guide-card')),
  decisionCards: document.querySelectorAll('.decision-card').length,
  leaderboard: Boolean(document.querySelector('.global-leaderboard')),
  automation: window.__CAPITAL_ERA__.state.player.automation.group.level,
  errors: 0,
})`);
await evaluate(`document.querySelector('[data-action="guide-next"]')?.click()`);
await wait(500);
const guideNext = await evaluate(`({ view: window.__CAPITAL_ERA__.view, step: window.__CAPITAL_ERA__.state.player.guide?.step, card: Boolean(document.querySelector('.guide-card')) })`);
await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(500);
await evaluate(`document.querySelector('.decision-card [data-action="resolve-decision"]')?.click()`);
await wait(600);
const decided = await evaluate(`({ pending: window.__CAPITAL_ERA__.state.world.decisionEvents.length, log: window.__CAPITAL_ERA__.state.world.decisionLog.length, toast: Boolean(document.querySelector('.toast')) })`);
await evaluate(`document.querySelector('[data-action="toggle-minimal-mode"]')?.click()`);
await wait(500);
const full = await evaluate(`({ minimal: window.__CAPITAL_ERA__.state.config.basic.minimalMode, nav: document.querySelectorAll('.sidebar-nav__item').length, view: window.__CAPITAL_ERA__.view })`);
console.log(JSON.stringify({ before, game, guideNext, decided, full, errors }, null, 2));
ws.close();
