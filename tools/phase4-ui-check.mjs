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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:4173/?demo=1&seed=PHASE4-UI' });
await wait(1500);
errors.length = 0;

const overview = await evaluate(`({
  decisions: document.querySelectorAll('.decision-card').length,
  leaderboard: Boolean(document.querySelector('.global-leaderboard')),
  leaderboardRows: document.querySelectorAll('.leaderboard-row').length,
  chip: Boolean(document.querySelector('.topbar-decision-chip')),
  nav: document.querySelectorAll('.sidebar-nav__item').length,
})`);
await evaluate(`document.querySelector('[data-action="ranking-metric"][data-metric="cash"]')?.click()`);
await wait(250);
const ranking = await evaluate(`({ active: document.querySelector('.leaderboard-tabs .is-active')?.textContent, rows: document.querySelectorAll('.leaderboard-row').length })`);
await evaluate(`document.querySelector('[data-action="open-next-decision"]')?.click()`);
await wait(350);
const modal = await evaluate(`({ title: document.querySelector('.modal-title')?.textContent ?? document.querySelector('.modal h2')?.textContent, choices: document.querySelectorAll('.decision-modal-choice').length, enabled: document.querySelectorAll('.decision-modal-choice:not(:disabled)').length })`);
await evaluate(`document.querySelector('.decision-modal-choice:not(:disabled)')?.click()`);
await wait(500);
const decided = await evaluate(`({ pending: window.__CAPITAL_ERA__.state.world.decisionEvents.length, log: window.__CAPITAL_ERA__.state.world.decisionLog.length })`);

await evaluate(`window.__CAPITAL_ERA__.navigate('world')`);
await wait(400);
const map = await evaluate(`({ hexes: document.querySelectorAll('.map-hex-region').length, banners: document.querySelectorAll('.map-country-banner').length, selected: document.querySelector('.map-country-banner.is-selected')?.textContent?.trim() })`);
await evaluate(`document.querySelector('.map-hex-region')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`);
await wait(350);
const regionModal = await evaluate(`({ title: document.querySelector('.modal-title')?.textContent ?? document.querySelector('.modal h2')?.textContent, modalHtml: Boolean(document.querySelector('#modal-root')?.innerHTML.trim()), modal: window.__CAPITAL_ERA__.modal, selectedRegionId: window.__CAPITAL_ERA__.ui.selectedRegionId })`);
await evaluate(`document.querySelector('[data-action="close-modal"]')?.click()`);
await wait(200);
await evaluate(`document.querySelector('[data-action="select-country"][data-country-id="houhu"]')?.click()`);
await wait(400);
const countrySelected = await evaluate(`({ selected: document.querySelector('.map-country-banner.is-selected')?.textContent?.trim(), dossier: document.querySelector('.country-dossier h2')?.textContent, ui: window.__CAPITAL_ERA__.ui.selectedCountryId })`);
const war = await evaluate(`({ panel: Boolean(document.querySelector('.war-panel')), islandHex: document.querySelectorAll('.map-hex-region').length })`);

await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(300);
await evaluate(`document.querySelector('[data-action="open-war"]')?.click()`);
await wait(350);
const warModal = await evaluate(`({ open: Boolean(document.querySelector('.war-modal')), text: document.querySelector('.war-modal h3')?.textContent, build: Boolean(document.querySelector('[data-action="open-build-company"]')) })`);
await evaluate(`document.querySelector('[data-action="close-modal"]')?.click()`);
await wait(200);
await evaluate(`window.__CAPITAL_ERA__.navigate('companies')`);
await wait(450);
await evaluate(`document.querySelector('[data-action="open-company"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`);
await wait(400);
const companyCash = await evaluate(`({
  modal: Boolean(document.querySelector('.modal')),
  text: document.querySelector('.modal')?.textContent?.includes('公司留存现金'),
  cash: window.__CAPITAL_ERA__.state.world.companies[window.__CAPITAL_ERA__.state.world.groups[window.__CAPITAL_ERA__.state.player.groupId].companyIds[0]]?.cash,
})`);
await evaluate(`document.querySelector('[data-action="close-modal"]')?.click()`);
await wait(200);
await evaluate(`window.__CAPITAL_ERA__.navigate('missions')`);
await wait(400);
const family = await evaluate(`(() => {
  const button = document.querySelector('[data-action="train-heir"]');
  const member = window.__CAPITAL_ERA__.state.player.family.members.find((m) => m.id === button?.dataset.memberId);
  window.__testTrain = { memberId: button?.dataset.memberId, skill: button?.dataset.skill };
  return {
    members: document.querySelectorAll('.family-member').length,
    trainButtons: document.querySelectorAll('[data-action="train-heir"]').length,
    before: member?.skills?.[button?.dataset.skill],
    heir: window.__CAPITAL_ERA__.state.player.family.heirId,
    target: button?.dataset.memberId,
    skill: button?.dataset.skill,
  };
})()`);
await evaluate(`document.querySelector('[data-action="train-heir"]')?.click()`);
await wait(500);
const trained = await evaluate(`(() => {
  const member = window.__CAPITAL_ERA__.state.player.family.members.find((m) => m.id === window.__testTrain?.memberId);
  return {
    after: member?.skills?.[window.__testTrain?.skill],
    log: window.__CAPITAL_ERA__.state.player.family.history.length,
    toast: Boolean(document.querySelector('.toast')),
  };
})()`);

const monthRefresh = await evaluate(`(() => {
  const app = window.__CAPITAL_ERA__;
  const sidebar = document.querySelector('.sidebar');
  sidebar.dataset.performanceMarker = 'keep-shell';
  const beforeTick = app.state.clock.tick;
  app.engine.advanceDays(30);
  return {
    sameSidebar: document.querySelector('.sidebar')?.dataset.performanceMarker === 'keep-shell',
    tickAdvanced: app.state.clock.tick === beforeTick + 30,
    view: app.view,
  };
})()`);
await wait(300);
monthRefresh.sameSidebarAfterWait = await evaluate(`document.querySelector('.sidebar')?.dataset.performanceMarker === 'keep-shell'`);

await evaluate(`window.__CAPITAL_ERA__.navigate('overview')`);
await wait(250);
await evaluate(`window.__CAPITAL_ERA__.engine.advanceDays(1080 - window.__CAPITAL_ERA__.state.clock.tick)`);
await wait(400);
await evaluate(`document.querySelector('[data-action="open-war"]')?.click()`);
await wait(400);
const warActive = await evaluate(`({
  active: window.__CAPITAL_ERA__.state.world.haoliyou?.active,
  supportButtons: document.querySelectorAll('[data-action="support-war"]').length,
  title: document.querySelector('.war-modal h3')?.textContent,
})`);
await evaluate(`document.querySelector('[data-action="support-war"][data-side="zhuzhu"][data-amount="3"]')?.click()`);
await wait(500);
const supported = await evaluate(`({
  side: window.__CAPITAL_ERA__.state.world.haoliyou?.playerSupportSide,
  support: window.__CAPITAL_ERA__.state.world.haoliyou?.support?.zhuzhu,
  modalStillOpen: Boolean(document.querySelector('.war-modal')),
})`);

console.log(JSON.stringify({ overview, ranking, modal, decided, map, regionModal, countrySelected, war, warModal, companyCash, family, trained, monthRefresh, warActive, supported, errors }, null, 2));
ws.close();
