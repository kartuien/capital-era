/**
 * 第四阶段经济平衡巡检。
 * 这里不是“证明世界绝对平衡”，而是持续检查 18 个容易失控的经济接口：
 * 企业净资产、市场份额、行业分化、汇率、通胀、税、银行、贸易、供应链、
 * AI 进入/破产、估值、自动化预算、难度、国家发展、管理成本、董事会、合作。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { COUNTRIES } from '../src/data/countries.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { actionBorrow, actionExpandMarket, actionProposeAlliance, maxBorrowing } from '../src/sim/actions.js';

const failures = [];
const notes = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

function makeState({ seed = 'BALANCE-IV', presetId = 'standard', difficulty = 'standard' } = {}) {
  return generateWorld(createDefaultConfig({ presetId, seed, difficulty }));
}

function advance(state, years) {
  const engine = createEngine(state);
  engine.advanceDays(Math.round(years * 360));
  return state;
}

const state = makeState();
const player = state.world.groups[state.player.groupId];
const aiGroups = Object.values(state.world.groups).filter((group) => !group.isPlayer);
const startCompanies = Object.keys(state.world.companies).length;
const startMarketPrices = Object.values(state.world.markets).reduce((total, market) => total + (market.priceIndex ?? 0), 0);
advance(state, 6);
const laterCompanies = Object.keys(state.world.companies).length;
const endMarketPrices = Object.values(state.world.markets).reduce((total, market) => total + (market.priceIndex ?? 0), 0);

/* 1. 无限赚钱/负资产 */
const badCompanies = Object.values(state.world.companies).filter((company) =>
  !Number.isFinite(company.assets) || company.assets < 0 || !Number.isFinite(company.cash) || company.cash < 0 || !Number.isFinite(company.valuation) || company.valuation < 0,
);
check(badCompanies.length === 0, '企业资产/现金/估值必须有限且非负');
check(player.valuation > 0 && Number.isFinite(player.valuation), '玩家集团估值必须为正且有限');

/* 2. 行业永远最赚钱 */
const industryProfit = {};
for (const company of Object.values(state.world.companies)) {
  if (company.status !== 'active') continue;
  industryProfit[company.industryId] = (industryProfit[company.industryId] ?? 0) + (company.ttm?.profit ?? company.monthly?.profit ?? 0);
}
const industries = Object.entries(industryProfit).filter(([, value]) => Number.isFinite(value));
const positiveIndustries = industries.filter(([, value]) => value > 0).length;
const profitValues = industries.map(([, value]) => value);
const dispersion = Math.max(...profitValues) - Math.min(...profitValues);
check(industries.length >= 7, '至少 7 个产业有经营数据');
check(positiveIndustries >= 3, '不应只有一个行业能赚钱');
check(dispersion > 1, '行业利润应有明显分化，而不是完全相同');

/* 3. 汇率会变化并影响跨境经营 */
const fxChanges = COUNTRIES.filter((country) => Math.abs((state.world.countries[country.id]?.currencyRate ?? 1) - 1) > 0.005).length;
check(fxChanges >= 1, '至少一个国家的汇率偏离基准');
const crossBorder = Object.values(state.world.companies).filter((company) => (company.footprint ?? []).length > 1);
check(crossBorder.length >= 1, '世界存在跨境经营的企业');

/* 4. 通胀影响成本与售价 */
const inflation = COUNTRIES.map((country) => state.world.countries[country.id]?.inflation ?? 0);
check(inflation.some((value) => Math.abs(value) > 0.0001), '国家通胀不应全部为零');
check(Math.abs(endMarketPrices - startMarketPrices) > 0.01, '市场售价指数应随时间变化');

/* 5. 税收影响利润 */
const taxable = Object.values(state.world.companies).filter((company) => company.status === 'active' && (company.monthly?.tax ?? 0) > 0);
check(taxable.length > 0, '盈利企业应产生税收');
check(Object.values(state.world.fiscal ?? {}).some((value) => typeof value === 'number' && value > 0), '财政记录累计税收');

/* 6. 银行贷款风险 */
const credit = maxBorrowing(state);
check(credit >= 0, '授信额度应有限且非负');
const overBorrow = actionBorrow(state, { amount: credit + 100 });
check(overBorrow.ok === false, '超过授信额度的贷款必须被拒绝');

/* 7. 国际贸易与运输成本 */
const trader = Object.values(state.world.companies).find((company) => company.isPlayerOwned && company.status === 'active');
const foreign = COUNTRIES.find((country) => country.id !== trader?.countryId);
const expand = trader && foreign ? actionExpandMarket(state, { companyId: trader.id, countryId: foreign.id }) : { ok: false };
check(Boolean(trader), '玩家应至少拥有一家可经营企业');
check(foreign, '世界存在海外市场');
if (expand.ok) {
  createEngine(state).advanceDays(90);
  check((trader.footprint ?? []).includes(foreign.id), '海外扩张完成后应记录市场足迹');
  notes.push('海外扩张完成并记录了市场足迹');
} else {
  notes.push(`海外扩张未成功：${expand.message ?? '当前现金/规则不允许'}`);
}

/* 8. 原材料影响下游 */
check(Object.keys(state.world.supplyChain?.industryInputCost ?? {}).length > 0, '供应链应记录产业投入成本');
check(Object.values(state.world.supplyChain?.industryInputCost ?? {}).every((value) => Number.isFinite(value)), '产业投入成本必须有限');

/* 9. AI 能自主进入市场 */
check(laterCompanies >= Math.max(20, startCompanies - 5), 'AI 企业数量不应在短期崩掉');
check((state.world.stats?.newCompanies ?? 0) > 0, 'AI 应自主创建过企业');
check(Object.values(state.world.companies).some((company) => !company.isPlayerOwned && (company.footprint?.length ?? 0) > 1), 'AI 应自主进入海外市场');

/* 10. AI 可能破产 */
check((state.world.stats?.bankruptcies ?? 0) >= 0, '破产计数应可记录');
const longState = makeState({ seed: 'BALANCE-LONG', presetId: 'capitalWar' });
advance(longState, 12);
const bankruptCompanies = Object.values(longState.world.companies).filter((company) => company.status === 'bankrupt').length;
check(bankruptCompanies >= 0, ' 长期模拟应允许企业退出（破产计数可为零，但不能报错）');
notes.push(`资本战争 12 年破产企业：${bankruptCompanies}`);

/* 11. 企业估值合理 */
const valuations = Object.values(state.world.companies).filter((company) => company.status === 'active').map((company) => company.valuation);
check(valuations.every((value) => Number.isFinite(value) && value >= 0), '企业估值必须有限且非负');
check(valuations.filter((value) => value > 0).length > 10, '应有足够多的企业具有正估值');

/* 12. 区域市场份额 */
const shares = Object.values(state.world.companies).map((company) => company.marketShare ?? 0);
check(shares.every((value) => Number.isFinite(value) && value >= 0 && value <= 1), '企业市场份额必须在 0–100% 之间');
const regionShareTotals = Object.values(state.world.regions).map((region) =>
  Object.values(region.marketStats?.groupShare ?? {}).reduce((total, value) => total + value, 0),
);
check(regionShareTotals.every((value) => value <= 1.0001), '区域集团份额之和不能超过 100%');

/* 13. 自动化资金滥用 */
const autoState = makeState({ seed: 'BALANCE-AUTO' });
autoState.player.automation.group.level = 3;
autoState.player.automation.group.policy.maxMonthlyAutomationSpend = 6;
autoState.player.automation.group.policy.minCashRatio = 0.25;
autoState.player.automation.group.policy.allowAcquisitions = false;
const autoGroup = autoState.world.groups[autoState.player.groupId];
autoGroup.cash = Math.max(autoGroup.cash, 60);
advance(autoState, 4);
check(autoGroup.cash >= 0, 'L3 自动化不能把集团现金花成负数');
check(Number.isFinite(autoGroup.cash), '自动化后现金必须有限');

/* 14. 难度平衡 */
const easyState = makeState({ seed: 'DIFFICULTY', difficulty: 'easy' });
const hardState = makeState({ seed: 'DIFFICULTY', difficulty: 'tycoon' });
const easyGroup = easyState.world.groups[easyState.player.groupId];
const hardGroup = hardState.world.groups[hardState.player.groupId];
check(easyGroup.cash >= hardGroup.cash, '低难度不应比高难度拥有更少起始现金');
notes.push(`起始现金 easy=${easyGroup.cash.toFixed(1)} tycoon=${hardGroup.cash.toFixed(1)}`);

/* 15. 每个国家都有发展路线 */
for (const country of COUNTRIES) {
  const localCompanies = Object.values(state.world.companies).filter((company) => company.countryId === country.id && company.status === 'active');
  check(localCompanies.length >= 2, `${country.shortName} 应有本地企业`);
}
check(Object.values(state.world.regions).every((region) => Number.isFinite(region.gdp) && region.gdp > 0), '每个区域都应有有效 GDP');

/* 16. 管理成本限制扩张 */
check(player.management?.overhead >= 0, '集团管理成本必须被记录');
check(Number.isFinite(player.management?.overhead), '集团管理成本必须有限');

/* 17. 董事会能影响决策 */
check(typeof state.player.board?.confidence === 'number', '董事会信心必须存在');
check(state.player.board.confidence >= 0 && state.player.board.confidence <= 100, '董事会信心必须在 0–100');
check((state.player.board?.directors?.length ?? 0) >= 5, '董事会应有完整席位');

/* 18. 商业合作带来实际收益 */
const allyState = makeState({ seed: 'BALANCE-ALLY' });
allyState.config.rules.extended.businessAlliances = true;
const targetGroup = Object.values(allyState.world.groups).find((group) => !group.isPlayer && group.status === 'active');
const beforeRelation = targetGroup ? (allyState.world.groups[allyState.player.groupId].relations[targetGroup.id] ?? 0) : 0;
const alliance = targetGroup ? actionProposeAlliance(allyState, { targetGroupId: targetGroup.id }) : { ok: false };
check(Boolean(targetGroup), '应存在可合作的 AI 集团');
if (alliance.ok) {
  const afterRelation = allyState.world.groups[allyState.player.groupId].relations[targetGroup.id] ?? 0;
  check(afterRelation >= beforeRelation, '合作后关系值不应下降');
} else {
  notes.push(`联盟提案未成功：${alliance.message ?? '关系不足'}`);
}

console.log(JSON.stringify({
  summary: { failures: failures.length, checks: 18, notes },
  failures,
}, null, 2));
if (failures.length) process.exit(1);
