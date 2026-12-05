/**
 * 纯炒股模式 UI 验收：向导入口、交易台、买入/卖出弹窗、持仓与物业。
 */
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
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await wait(1500);
await evaluate(`document.querySelector('[data-action="wizard-play-style"][data-style="trading"]')?.click()`);
await wait(250);
for (let step = 0; step < 12; step += 1) {
  if (step === 2) {
    await evaluate(`(() => { const input = document.querySelector('[data-field="basic.groupName"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '远见投资'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  await evaluate(`document.querySelector('[data-action="wizard-next"]')?.click()`);
  await wait(step === 11 ? 800 : 220);
}
const before = await evaluate(`({
  trading: window.__CAPITAL_ERA__.wizard?.config.basic.tradingMode,
  start: Boolean(document.querySelector('[data-action="start-world"]')),
})`);
await evaluate(`document.querySelector('[data-action="start-world"]')?.click()`);
await wait(1900);
const desk = await evaluate(`({
  view: window.__CAPITAL_ERA__.view,
  title: document.querySelector('.topbar__title-row h1')?.textContent,
  trading: window.__CAPITAL_ERA__.state.config.basic.tradingMode,
  nav: document.querySelectorAll('.sidebar-nav__item').length,
  tableRows: document.querySelectorAll('.trading-table tbody tr').length,
  cash: window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash,
  hasBuy: Boolean(document.querySelector('[data-action="open-stock-trade"][data-side="buy"]')),
  tabs: document.querySelectorAll('[data-action="trading-tab"]').length,
})`);
await evaluate(`document.querySelector('[data-action="open-stock-trade"][data-side="buy"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`);
await wait(450);
const order = await evaluate(`({ open: Boolean(document.querySelector('.stock-order')), units: document.querySelector('[data-modal-field="units"]')?.value, submit: Boolean(document.querySelector('[data-action="submit-stock-trade"]')) })`);
await evaluate(`document.querySelector('[data-action="submit-stock-trade"]')?.click()`);
await wait(800);
const bought = await evaluate(`({
  positions: Object.keys(window.__CAPITAL_ERA__.state.player.trading?.positions ?? {}).length,
  cash: window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].cash,
  toast: Boolean(document.querySelector('.toast')),
})`);
await evaluate(`document.querySelector('[data-action="trading-tab"][data-tab="positions"]')?.click()`);
await wait(400);
const positions = await evaluate(`({ rows: document.querySelectorAll('[data-action="open-stock-trade"][data-side="sell"]').length, title: document.querySelector('.view--trading .panel-head h2')?.textContent })`);
await evaluate(`document.querySelector('[data-action="open-stock-trade"][data-side="sell"]')?.click()`);
await wait(400);
await evaluate(`document.querySelector('[data-action="submit-stock-trade"]')?.click()`);
await wait(800);
const sold = await evaluate(`({
  positions: Object.keys(window.__CAPITAL_ERA__.state.player.trading?.positions ?? {}).length,
  realized: window.__CAPITAL_ERA__.state.player.trading?.realizedPnl,
})`);
await evaluate(`document.querySelector('[data-action="trading-tab"][data-tab="properties"]')?.click()`);
await wait(400);
const properties = await evaluate(`({ title: document.querySelector('.view--trading .panel-head h2')?.textContent, buyButtons: document.querySelectorAll('[data-action="open-buy-property"]').length })`);
await evaluate(`document.querySelector('[data-action="open-buy-property"]')?.click()`);
await wait(400);
const propertyModal = await evaluate(`({ open: Boolean(document.querySelector('[data-action="submit-property"]')), hasAmount: Boolean(document.querySelector('[data-modal-field="amount"]')) })`);
await evaluate(`document.querySelector('[data-action="submit-property"]')?.click()`);
await wait(800);
const propertyBought = await evaluate(`({ holdings: window.__CAPITAL_ERA__.state.player.holdings?.realEstate?.length ?? 0, sellButtons: document.querySelectorAll('[data-action="sell-property"]').length })`);
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await wait(300);
await evaluate(`document.querySelector('[data-action="trading-tab"][data-tab="stocks"]')?.click()`);
await wait(500);
const mobile = await evaluate(`({ docWidth: document.documentElement.scrollWidth, viewport: innerWidth, tableScroll: document.querySelector('.trading-table-wrap')?.scrollWidth ?? 0, tableClient: document.querySelector('.trading-table-wrap')?.clientWidth ?? 0 })`);
console.log(JSON.stringify({ before, desk, order, bought, positions, sold, properties, propertyModal, propertyBought, mobile, errors }, null, 2));
ws.close();
