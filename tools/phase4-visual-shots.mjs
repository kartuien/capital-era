import { writeFileSync } from 'node:fs';

const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const target = targets.find((item) => item.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message.result);
    pending.delete(message.id);
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const requestId = ++id;
  pending.set(requestId, resolve);
  ws.send(JSON.stringify({ id: requestId, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shot = async (name) => {
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(`shots/${name}.png`, Buffer.from(result.data, 'base64'));
};
await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1400);
await evaluate(`document.querySelector('[data-action="wizard-play-style"][data-style="minimal"]')?.click()`);
await wait(250);
await evaluate(`document.querySelector('input[data-field="basic.guideMode"]')?.click()`);
await wait(250);
for (let step = 0; step < 12; step += 1) {
  if (step === 2) {
    await evaluate(`(() => { const input = document.querySelector('[data-field="basic.groupName"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '猪蹄控股'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  if (step === 1) await evaluate(`document.querySelector('[data-action="wizard-country"][data-country-id="zhuzhu"]')?.click()`);
  await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
  await wait(step === 10 ? 800 : 220);
}
await evaluate(`document.querySelector('[data-action="start-world"]')?.click()`);
await wait(1800);
await shot('p4-minimal-guide');
await evaluate(`document.querySelector('[data-action="open-next-decision"]')?.click()`);
await wait(350);
await shot('p4-decision-modal');
await evaluate(`document.querySelector('[data-action="close-modal"]')?.click()`);
await wait(200);
await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(300);
await evaluate(`document.querySelector('[data-action="toggle-minimal-mode"]')?.click()`);
await wait(500);
await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(300);
await shot('p4-guide-full');
console.log('phase4 visual shots captured');
ws.close();
