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
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1500);
const steps = [];
for (let step = 0; step < 12; step += 1) {
  const title = await evaluate(`document.querySelector('.wizard-step.is-active .wizard-step__copy strong')?.textContent`);
  steps.push({ step, title });
  if (step === 1) await evaluate(`document.querySelector('[data-action="wizard-country"][data-country-id="zhuzhu"]')?.click()`);
  if (step === 2) {
    await evaluate(`(() => { const input = document.querySelector('[data-field="basic.groupName"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '猪蹄控股'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  if (step === 3) await evaluate(`document.querySelector('[data-action="wizard-start-size"][data-size="medium"]')?.click()`);
  await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
  await wait(step === 10 ? 900 : 250);
}
const review = await evaluate(`({
  title: document.querySelector('.wizard-step.is-active .wizard-step__copy strong')?.textContent,
  preview: Boolean(document.querySelector('.preview-world .ce-map')),
  group: document.querySelector('.review-hero h2')?.textContent,
  start: Boolean(document.querySelector('[data-action="start-world"]')),
})`);
await evaluate(`document.querySelector('[data-action="start-world"]')?.click()`);
await wait(2200);
const game = await evaluate(`({ title: document.querySelector('.topbar__title-row h1')?.textContent, group: document.querySelector('.sidebar__group-copy strong')?.textContent, view: window.__CAPITAL_ERA__?.view, errors: document.querySelectorAll('.error').length })`);
console.log(JSON.stringify({ steps, review, game, errors }, null, 2));
ws.close();
