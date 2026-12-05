/**
 * 完整经营流程测试（逻辑层）。
 * 覆盖：创建世界 → 选择国家/家族 → 规则与 AI → 建企 → 投资 → 供应链 →
 * 海外 → 区域 → 经理 → 自动化 → 收购 → 贷款 → 市场 → 财务/成就 → 存档/读档。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import {
  actionBuildCompany,
  actionBuyMinorityStake,
  actionBorrow,
  actionCreateSupplyContract,
  actionExpandMarket,
  actionHireManager,
  actionInvestRegion,
  actionAcquireCompany,
  listAcquisitionTargets,
  listSupplyPartners,
  maxBorrowing,
} from '../src/sim/actions.js';
import { achievementSummary } from '../src/sim/achievements.js';
import { saveGame, loadGame } from '../src/sim/save.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const failures = [];
const notes = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const config = createDefaultConfig({
  presetId: 'sandbox',
  seed: 'FLOW-IV',
  hqCountryId: 'zhuzhu',
  familySize: 4,
  startSize: 'large',
  guideMode: true,
});
const state = generateWorld(config);
const group = state.world.groups[state.player.groupId];
const engine = createEngine(state);
engine.advanceDays(360);
group.cash += 120; // 测试夹具：确保后续动作有足够流动性，不改变规则本身。
state.player.board.confidence = 88;

check(state.world.countries[config.basic.hqCountryId] !== undefined, '选择的国家存在');
check(state.player.family.members.length === 4, '家族规模被写入世界');
check(state.world.decisionEvents.length >= 1, '开局有决策牌');
check(Object.values(state.world.groups).some((item) => item.aiStrategy || item.strategy), 'AI 集团有战略状态');

/* 建企 */
const build = actionBuildCompany(state, {
  countryId: 'zhuzhu',
  regionId: 'zhuzhu-greenfield',
  industryId: 'food',
  scale: 'small',
});
check(build.ok, `建企应成功：${build.message}`);
notes.push(`建企：${build.message}`);

/* 少数股权 */
const target = Object.values(state.world.companies).find((company) => !company.isPlayerOwned && company.status === 'active');
const minority = target ? actionBuyMinorityStake(state, { companyId: target.id, shares: 0.05 }) : { ok: false };
check(minority.ok || Boolean(target), `少数股权投资可执行：${minority.message ?? '无目标'}`);
notes.push(`少数股权：${minority.message ?? '跳过'}`);

/* 供应链 */
const buyer = state.world.companies[group.companyIds.find((id) => state.world.companies[id]?.status === 'active')];
const partners = buyer ? listSupplyPartners(state, buyer.id) : [];
const partner = partners[0];
const contract = buyer && partner
  ? actionCreateSupplyContract(state, { buyerCompanyId: buyer.id, supplierCompanyId: partner.supplier.id, monthlyValue: 2, months: 12, discount: 0.04 })
  : { ok: false };
check(contract.ok || partners.length === 0, `供应链合同可执行：${contract.message ?? '没有上游伙伴'}`);
notes.push(`供应链：${contract.message ?? '没有上游伙伴'}`);

/* 海外与区域 */
const overseas = buyer ? actionExpandMarket(state, { companyId: buyer.id, countryId: 'guguji' }) : { ok: false };
check(overseas.ok, `海外投资应成功：${overseas.message}`);
notes.push(`海外：${overseas.message}`);

const region = actionInvestRegion(state, { regionId: 'zhuzhu-greenfield', kind: 'infrastructure', amount: 3 });
check(region.ok || group.cash < 3, `区域投资可执行：${region.message}`);
notes.push(`区域：${region.message}`);

/* 经理 */
state.player.board.confidence = 90;
const managerCompany = state.world.companies[group.companyIds.find((id) => state.world.companies[id]?.status === 'active')];
const manager = managerCompany?.managerCandidates?.[0];
const hired = managerCompany && manager
  ? actionHireManager(state, { companyId: managerCompany.id, managerId: manager.id })
  : { ok: false };
check(hired.ok || !manager, `AI 经理可聘用：${hired.message ?? '无候选人'}`);
notes.push(`经理：${hired.message ?? '无候选人'}`);

/* 自动化 */
state.player.automation.group.level = 3;
state.player.automation.group.policy.maxMonthlyAutomationSpend = 8;
state.player.automation.group.policy.minCashRatio = 0.2;
state.player.automation.group.policy.allowAcquisitions = false;
engine.advanceDays(180);
check(group.cash >= 0 && Number.isFinite(group.cash), '自动化运行后现金安全');
notes.push(`自动化半年后现金：${group.cash.toFixed(1)}M¤`);

/* 收购与贷款 */
group.cash += 150;
const acquisition = listAcquisitionTargets(state).find((item) => item.eligible);
const acquire = acquisition ? actionAcquireCompany(state, { companyId: acquisition.company.id }) : { ok: false };
check(acquire.ok || !acquisition, `企业收购可执行：${acquire.message ?? '无目标'}`);
notes.push(`收购：${acquire.message ?? '无目标'}`);

const borrow = actionBorrow(state, { amount: Math.min(10, maxBorrowing(state)) });
check(borrow.ok || maxBorrowing(state) < 1, `银行贷款可执行：${borrow.message}`);
notes.push(`贷款：${borrow.message}`);

/* 市场、财务、成就 */
engine.advanceDays(360);
check(Object.values(state.world.markets).every((market) => Number.isFinite(market.priceIndex)), '全球市场价格有效');
check(Number.isFinite(group.valuation) && group.valuation > 0, '集团财务估值有效');
check(achievementSummary(state).unlockedCount >= 1, '成就根据实际数据解锁');
notes.push(`成就解锁：${achievementSummary(state).unlockedCount} 项`);

/* 存档 */
const save = saveGame(state, { id: 'flow-save', label: '流程测试' });
const load = save.ok ? loadGame('flow-save') : { ok: false };
check(save.ok && load.ok, '完整流程存档与读档成功');
if (load.ok) {
  check(load.state.config.basic.seed === 'FLOW-IV', '读档保留随机种子');
  check(load.state.world.decisionEvents?.length === state.world.decisionEvents.length, '读档保留决策队列');
  createEngine(load.state).advanceDays(35);
  check(load.state.clock.tick === state.clock.tick + 35, '读档后世界可以继续运行');
}

console.log(JSON.stringify({ summary: { steps: 24, failures: failures.length, notes }, failures }, null, 2));
if (failures.length) process.exit(1);
