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
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(shotsDir, name), Buffer.from(result.data, 'base64'));
}
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1400);
await shot('p3-wizard-mode.png');
await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
await wait(300);
await shot('p3-wizard-country.png');
await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
await wait(300);
await shot('p3-wizard-name.png');
await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
await wait(300);
await shot('p3-wizard-family.png');
await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
await wait(300);
await shot('p3-wizard-seed.png');
console.log('wizard shots captured');
ws.close();
