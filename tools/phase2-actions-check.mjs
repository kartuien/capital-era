/**
 * 第二阶段交互验收：自动化授权/规则、董事会模式、贷款期限、经理与用工。
 */
const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const target = targets.find((item) => item.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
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
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE2-ACTIONS' });
await sleep(2200);
await ev(`window.__CAPITAL_ERA__.navigate('strategy')`);
await sleep(500);

// 1. 设置集团 L1
await ev(`document.querySelector('[data-action="open-auto-level"][data-scope="group"]').click()`);
await sleep(250);
await ev(`(() => { const input = [...document.querySelectorAll('[data-modal-field="level"]')].find(el => el.value === '1'); input.click(); })()`);
await ev(`document.querySelector('[data-action="submit-auto-level"]').click()`);
await sleep(500);
const level = await ev(`window.__CAPITAL_ERA__.state.player.automation.group.level`);

// 2. 创建规则
await ev(`document.querySelector('[data-action="open-auto-rule"][data-scope="group"]').click()`);
await sleep(300);
await ev(`(() => {
  const root = document.querySelector('.modal');
  const set = (name, value) => { const el = root.querySelector('[data-modal-field="' + name + '"]'); if (el) el.value = value; };
  set('name', '测试：现金安全线');
  set('metric', 'cashRatio');
  set('threshold', '0.05');
  set('durationMonths', '1');
  set('frequencyMonths', '1');
  set('action', 'pauseInvestment');
  set('approval', 'auto');
  set('budget', '0');
  set('maxSpend', '0');
})()`);
await ev(`document.querySelector('[data-action="submit-auto-rule"]').click()`);
await sleep(500);
const rules = await ev(`window.__CAPITAL_ERA__.state.player.automation.group.rules.map(r => r.name)`);

// 3. 董事会模式
await ev(`window.__CAPITAL_ERA__.navigate('group')`);
await sleep(500);
await ev(`document.querySelector('[data-action="set-board-mode"][data-mode="self"]').click()`);
await sleep(400);
const boardMode = await ev(`window.__CAPITAL_ERA__.state.player.board.mode`);

// 4. 贷款 60 个月
await ev(`window.__CAPITAL_ERA__.navigate('finance')`);
await sleep(400);
await ev(`document.querySelector('[data-action="open-loan"]').click()`);
await sleep(300);
const loanModal = await ev(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  termOptions: document.querySelectorAll('[data-modal-field="termMonths"] option').length,
  rate: document.querySelector('.modal-estimate-card strong')?.textContent,
})`);
await ev(`(() => { const input = document.querySelector('#modal-loan-amount'); if (input) { input.value = '1'; } })()`);
await ev(`document.querySelector('[data-action="submit-loan"]').click()`);
await sleep(500);
const loans = await ev(`window.__CAPITAL_ERA__.state.world.loans.length`);

// 5. 公司自动化与经理
await ev(`window.__CAPITAL_ERA__.navigate('companies')`);
await sleep(400);
const playerCompanyId = await ev(`window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].companyIds[0]`);
await ev(`window.__CAPITAL_ERA__.openModal('company-detail', { companyId: ${JSON.stringify(playerCompanyId)} })`);
await sleep(300);
await ev(`document.querySelector('[data-action="open-manager"]').click()`);
await sleep(300);
const candidate = await ev(`document.querySelector('[data-action="hire-manager"]')?.dataset.managerId`);
await ev(`document.querySelector('[data-action="hire-manager"]').click()`);
await sleep(500);
const manager = await ev(`window.__CAPITAL_ERA__.state.world.companies[${JSON.stringify(playerCompanyId)}].manager?.name`);
await ev(`window.__CAPITAL_ERA__.openModal('company-detail', { companyId: ${JSON.stringify(playerCompanyId)} })`);
await sleep(250);
await ev(`document.querySelector('[data-action="open-company-auto"]').click()`);
await sleep(300);
const autoModal = await ev(`({
  title: document.querySelector('.modal__head h2')?.textContent,
  fields: document.querySelectorAll('.modal [data-modal-field]').length,
})`);
await ev(`(() => { const input = document.querySelector('[data-modal-field="marketingRate"]'); if (input) input.value = '6'; })()`);
await ev(`document.querySelector('[data-action="submit-company-auto"]').click()`);
await sleep(500);
const companyAutoSaved = await ev(`window.__CAPITAL_ERA__.state.player.automation.companies[${JSON.stringify(playerCompanyId)}]?.preferences?.marketingRate`);

// 6. 用工：从公司档案打开用工管理
await ev(`window.__CAPITAL_ERA__.openModal('company-detail', { companyId: ${JSON.stringify(playerCompanyId)} })`);
await sleep(200);
await ev(`document.querySelector('[data-action="open-labor"]').click()`);
await sleep(300);
const beforeEmployees = await ev(`window.__CAPITAL_ERA__.state.world.companies[${JSON.stringify(playerCompanyId)}].workforce.employees`);
await ev(`document.querySelector('[data-action="labor-quick"][data-kind="hire"]').click()`);
await sleep(400);
const afterEmployees = await ev(`window.__CAPITAL_ERA__.state.world.companies[${JSON.stringify(playerCompanyId)}].workforce.employees`);

console.log(JSON.stringify({ level, rules, boardMode, loanModal, loans, candidate, manager, autoModal, companyAutoSaved, employees: { beforeEmployees, afterEmployees }, errors }, null, 2));
ws.close();
