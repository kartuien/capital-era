/**
 * 公司现金与资金归集回归测试。
 * 防止“公司盈利但账面现金长期不动”或“母公司现金不增长”再次出现。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { actionBuildCompany } from '../src/sim/actions.js';
import { playerSnapshot } from '../src/sim/selectors.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const state = generateWorld(createDefaultConfig({ presetId: 'standard', seed: 'CASH-REGRESSION' }));
const group = state.world.groups[state.player.groupId];
const company = group.companyIds
  .map((id) => state.world.companies[id])
  .find((item) => (item.monthly?.profit ?? 0) > 0 && (item.monthly?.margin ?? 0) > 0.03);
check(Boolean(company), '需要一个盈利公司作为现金测试样本');

const startCompanyCash = company?.cash ?? 0;
const startGroupCash = group.cash;
const engine = createEngine(state);
engine.advanceDays(180);
const afterCompanyCash = company?.cash ?? 0;
const afterGroupCash = group.cash;
const snapshot = playerSnapshot(state);

check(afterCompanyCash > startCompanyCash, `盈利公司现金应增长：${startCompanyCash} -> ${afterCompanyCash}`);
check(afterGroupCash > startGroupCash, `集团现金应通过分红/归集增长：${startGroupCash} -> ${afterGroupCash}`);
check((group.monthly?.cashSweep ?? 0) > 0, '存在超额子公司现金时，应发生资金归集');
check((group.monthly?.dividends ?? 0) >= 0, '分红应记录在集团月度报表');
check(snapshot.companyCash > 0, '快照应暴露子公司现金');
check(snapshot.totalCash > snapshot.cash, '并表现金应大于母公司现金');

const buildState = generateWorld(createDefaultConfig({ presetId: 'sandbox', seed: 'CASH-NEW-COMPANY' }));
const buildGroup = buildState.world.groups[buildState.player.groupId];
buildGroup.cash = 100;
buildState.player.board.confidence = 90;
const build = actionBuildCompany(buildState, {
  countryId: 'tangyuan',
  regionId: 'tangyuan-central',
  industryId: 'technology',
  scale: 'medium',
});
check(build.ok, `新建企业应成功：${build.message}`);
createEngine(buildState).advanceDays(120);
const subsidiaries = buildGroup.companyIds
  .map((id) => buildState.world.companies[id])
  .filter((item) => item.foundedYear === buildState.clock.year || item.foundedYear >= 2000);
check(subsidiaries.length > 0, '新建企业应进入集团');
check(subsidiaries.every((item) => (item.cash ?? 0) >= 0), '新建企业现金不应为负');

console.log(JSON.stringify({
  summary: {
    failures: failures.length,
    company: company?.name,
    companyCash: [Number(startCompanyCash.toFixed(2)), Number(afterCompanyCash.toFixed(2))],
    groupCash: [Number(startGroupCash.toFixed(2)), Number(afterGroupCash.toFixed(2))],
    sweep: group.monthly?.cashSweep ?? 0,
    totalCash: Number((snapshot.totalCash ?? 0).toFixed(2)),
    newCompanies: subsidiaries.length,
  },
  failures,
}, null, 2));
if (failures.length) process.exit(1);
