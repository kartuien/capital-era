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
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE3-VISUAL&view=overview' });
await wait(2200);
for (const view of ['overview', 'world', 'investment', 'regions', 'board', 'planning', 'strategy', 'relations', 'research', 'events', 'missions', 'companies', 'finance', 'settings']) {
  await evaluate(`window.__CAPITAL_ERA__.navigate(${JSON.stringify(view)})`);
  await wait(250);
  await shot(`p3-${view}.png`);
}
await evaluate(`window.__CAPITAL_ERA__.navigate('world')`);
await wait(300);
await evaluate(`document.querySelector('[data-action="set-map-layer"][data-layer="influence"]')?.click()`);
await wait(350);
await shot('p3-world-influence.png');
ws.close();
console.log('shots captured');
