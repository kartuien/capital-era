/**
 * 自动化模拟测试：种子复现、世界结构、15 年长跑与玩家行动。
 * 不依赖浏览器；Node >= 20。
 */
import assert from 'node:assert/strict';
import { generateWorld } from '../src/generation/worldgen.js';
import { createDefaultConfig, setRuleEnabled, resolveRules } from '../src/data/settings.js';
import { createEngine } from '../src/sim/engine.js';
import {
  actionBuildCompany,
  actionAcquireCompany,
  actionInvestRegion,
  actionBorrow,
  actionOpenFutures,
  actionCloseFutures,
  actionProposeAlliance,
  actionBuyProperty,
  acquisitionPrice,
  acquisitionFunding,
  listAcquisitionTargets,
  listFuturesPositions,
  maxBorrowing,
} from '../src/sim/actions.js';
import { importSaveJson, exportSaveJson } from '../src/sim/save.js';

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}

function baseConfig(overrides = {}) {
  return createDefaultConfig({
    presetId: 'standard',
    seed: 'TEST-SEED-ALPHA',
    groupName: '磐石控股',
    hqCountryId: 'tangyuan',
    familyName: '沈',
    ...overrides,
  });
}

function stableWorldSnapshot(state) {
  const stripMeta = (event) => {
    const copy = { ...event };
    delete copy.createdAt;
    return copy;
  };
  return JSON.stringify({
    groups: Object.values(state.world.groups).map((group) => ({
      id: group.id,
      name: group.name,
      valuation: group.valuation,
      cash: group.cash,
      companyIds: group.companyIds,
      styleId: group.styleId,
      goal: group.goal,
    })),
    companies: Object.values(state.world.companies).map((company) => ({
      id: company.id,
      name: company.name,
      groupId: company.groupId,
      assets: company.assets,
      capacity: company.capacity,
      valuation: company.valuation,
      revenue: company.monthly.revenue,
      profit: company.monthly.profit,
    })),
    regions: Object.values(state.world.regions).map((region) => ({
      id: region.id,
      population: region.population,
      gdp: region.gdp,
      businessClimate: region.businessClimate,
    })),
    markets: Object.values(state.world.markets).map((market) => ({
      id: market.id,
      price: market.priceIndex,
      demand: market.demand,
      supply: market.supply,
    })),
    events: state.world.events.map(stripMeta),
    family: state.player.family.members.map((member) => ({
      name: member.name,
      age: member.age,
      ability: member.ability,
    })),
    seed: state.config.basic.seed,
    config: state.config,
  });
}

/* 1. 同一种子与配置生成完全相同的初始世界 */
const stateA = generateWorld(baseConfig());
const stateB = generateWorld(baseConfig());
check(stableWorldSnapshot(stateA) === stableWorldSnapshot(stateB), 'same seed + config must reproduce initial world');
check(stateA.world.seed === 'TEST-SEED-ALPHA', 'seed must be persisted');

/* 2. 数据完整性 */
check(Object.keys(stateA.world.countries).length === 7, 'seven countries');
check(Object.keys(stateA.world.regions).length === 22, '22 regions including the contested island');
check(Object.keys(stateA.world.groups).length === 22, '21 AI groups + player group');
const aiCompanyCount = Object.values(stateA.world.companies).filter((company) => !company.isPlayerOwned).length;
check(aiCompanyCount >= 42 && aiCompanyCount <= 70, 'AI company count varies within a plausible range');
check(Object.keys(stateA.world.markets).length === 70, '10 industries x 7 countries markets');
check(stateA.player.family.members.length === stateA.config.basic.familySize, 'family size matches config');

const allNumbersFinite = (() => {
  let ok = true;
  const walk = (value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) ok = false;
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(stateA.world);
  walk(stateA.clock);
  return ok;
})();
check(allNumbersFinite, 'initial world contains only finite numbers');
check(stateA.world.events.some((event) => event.type === 'acquisition'), 'initial acquisition listings produce a news event');
check(
  Object.values(stateA.world.companies).some((company) => company.forSale),
  'some companies must be available for acquisition at start',
);

/* 3. 规则依赖：关闭基础机制会级联关闭依赖它的高级机制 */
let dependencyConfig = baseConfig();
dependencyConfig = setRuleEnabled(dependencyConfig, 'advancedFinance', true);
check(dependencyConfig.rules.extended.bankLoans === true, 'enabling advanced finance requires bank loans');
dependencyConfig = setRuleEnabled(dependencyConfig, 'bankLoans', false);
check(dependencyConfig.rules.advanced.advancedFinance === false, 'disabling bank loans cascades advanced finance off');
const resolved = resolveRules({ extended: {}, advanced: { tradePolicy: true } });
check(resolved.extended.internationalTrade === true, 'trade policy requires international trade');
check(Object.values(resolved.core).every(Boolean), 'core rules are always enabled');

/* 4. 玩家行动：收购（可用授信融资） */
const actionState = generateWorld(baseConfig());
const playerGroup = actionState.world.groups[actionState.player.groupId];
let targets = listAcquisitionTargets(actionState);
let target = targets.find((item) => item.eligible && item.price <= acquisitionFunding(actionState, item.price).available);
if (!target) {
  const credit = maxBorrowing(actionState);
  if (credit > 1) actionBorrow(actionState, { amount: Math.min(credit, 45) });
  targets = listAcquisitionTargets(actionState);
  target = targets.find((item) => item.eligible && item.price <= acquisitionFunding(actionState, item.price).available);
}
check(Boolean(target), 'at least one acquisition target should be fundable at start');
if (target) {
  const beforeCompanies = playerGroup.companyIds.length;
  const beforeDebt = playerGroup.debt;
  const targetId = target.company.id;
  const price = acquisitionPrice(actionState, target.company);
  const result = actionAcquireCompany(actionState, { companyId: targetId });
  check(result.ok, `acquisition should succeed: ${result.message}`);
  check(playerGroup.companyIds.length === beforeCompanies + 1, 'acquired company joins player group');
  check(actionState.world.companies[targetId].isPlayerOwned === true, 'acquired company marked player-owned');
  check(playerGroup.debt >= beforeDebt, 'acquisition may use debt financing');
  check(playerGroup.cash >= 0, 'acquisition must not overdraw cash');
  check(actionState.world.stats.playerAcquisitions === 1, 'player acquisition statistic increments');
  check(price > 0, 'acquisition price recorded');
}

/* 5. 玩家行动：建企、贷款、区域投资 */
// 收购会消耗授信，因此用同一配置的干净世界单独验证建企/区域投资。
const buildState = generateWorld(baseConfig());
const buildPlayer = buildState.world.groups[buildState.player.groupId];
const build = actionBuildCompany(buildState, {
  countryId: 'zhuzhu',
  regionId: 'zhuzhu-greenfield',
  industryId: 'food',
  scale: 'small',
});
if (!build.ok) {
  const loan = actionBorrow(buildState, { amount: Math.max(1, maxBorrowing(buildState) > 5 ? 5 : 1) });
  check(loan.ok, `borrow should succeed: ${loan.message}`);
  const buildAfterLoan = actionBuildCompany(buildState, {
    countryId: 'zhuzhu',
    regionId: 'zhuzhu-greenfield',
    industryId: 'food',
    scale: 'small',
  });
  check(buildAfterLoan.ok, `build should succeed after loan: ${buildAfterLoan.message}`);
}
check(buildPlayer.projects.length > 0, 'new company project queued');
check(buildPlayer.cash >= 0, 'cash remains non-negative after build/loan');
const regionBefore = buildState.world.regions['zhuzhu-greenfield'].infrastructure;
const invest = actionInvestRegion(buildState, {
  regionId: 'zhuzhu-greenfield',
  kind: 'infrastructure',
  amount: Math.min(3, buildPlayer.cash),
});
check(invest.ok, `region investment should succeed: ${invest.message}`);
check(buildState.world.regions['zhuzhu-greenfield'].infrastructure > regionBefore, 'region infrastructure increases');

/* 6. 项目完成与长跑稳定性 */
const engine = createEngine(buildState);
engine.advanceDays(30 * 4);
const completedCompany = buildState.world.companies[
  Object.keys(buildState.world.companies).find((id) => id.startsWith('co-') && !id.includes('player'))
];
check(Boolean(completedCompany), 'company registry remains available');
const newCompanies = Object.values(buildState.world.companies).filter((company) => company.newlyFounded);
check(newCompanies.length >= 1, 'greenfield project completes after construction period');

const longState = generateWorld(baseConfig({ seed: 'LONG-RUN-TEST', presetId: 'capitalWar' }));
const longEngine = createEngine(longState);
const start = Date.now();
for (let year = 0; year < 15; year += 1) {
  longEngine.advanceDays(360);
}
const elapsed = Date.now() - start;
check(elapsed < 30000, `15-year simulation should be fast (actual ${elapsed}ms)`);
check(longState.clock.tick === 15 * 360, '15 years = 5400 ticks');
check(Object.values(longState.world.groups).every((group) => Number.isFinite(group.valuation) && group.valuation >= 0), 'group valuations remain finite and non-negative');
check(Object.values(longState.world.companies).every((company) => Number.isFinite(company.assets) && company.assets >= 0), 'company assets remain finite');
check(longState.world.events.length > 10, 'events accumulate over long simulation');
check(longState.player.objectives.every((objective) => Number.isFinite(objective.progress)), 'objective progress is finite');
check(longState.world.indices.market.length > 1, 'market index history grows');
check(longState.world.markets && Object.keys(longState.world.markets).length === 70, 'markets persist through simulation');

/* 7. 商品期货：保证金、盯市与平仓 */
const futuresState = generateWorld(baseConfig({ presetId: 'sandbox', seed: 'FUTURES-TEST' }));
check(Boolean(futuresState.world.futures?.energy), 'futures contracts initialized');
const futuresGroup = futuresState.world.groups[futuresState.player.groupId];
const futuresOpen = actionOpenFutures(futuresState, {
  contractId: 'energy',
  direction: 'long',
  notional: 10,
});
check(futuresOpen.ok, `futures open should succeed: ${futuresOpen.message}`);
check(futuresState.player.holdings.futures.length === 1, 'futures position recorded');
check(listFuturesPositions(futuresState).length === 1, 'futures position summarized for UI');
const futuresEngine = createEngine(futuresState);
futuresEngine.advanceDays(30);
check(futuresState.player.holdings.futures.length === 1, 'futures position survives one mark');
const futuresPosition = listFuturesPositions(futuresState)[0];
check(Number.isFinite(futuresPosition.currentIndex), 'futures mark-to-market index is finite');
const closeResult = actionCloseFutures(futuresState, { positionId: futuresPosition.id });
check(closeResult.ok, `futures close should succeed: ${closeResult.message}`);
check(futuresState.player.holdings.futures.length === 0, 'futures position removed after close');
check(Number.isFinite(futuresState.world.groups[futuresState.player.groupId].cash), 'futures close keeps cash finite');
check(futuresGroup.cash >= 0, 'group cash non-negative after futures lifecycle');

/* 7b. 联盟与物业的基础闭环 */
const allianceTarget = Object.values(futuresState.world.groups).find(
  (group) => !group.isPlayer && group.status === 'active',
);
const allianceResult = actionProposeAlliance(futuresState, { targetGroupId: allianceTarget.id });
check(allianceResult?.ok === true, `alliance proposal should resolve cleanly: ${allianceResult?.message}`);
check(
  allianceResult?.accepted === false || futuresState.world.alliances.length >= 1,
  'accepted alliance is persisted or rejection resolved',
);
const propertyResult = actionBuyProperty(futuresState, { regionId: 'tangyuan-central', amount: 5 });
check(propertyResult?.ok === true, `property purchase should succeed: ${propertyResult?.message}`);
check(futuresState.player.holdings.realEstate.length === 1, 'property holding persisted');
check(futuresState.player.holdings.realEstate[0].monthlyIncome > 0, 'property produces rental income');

/* 8. 关闭全部可选机制的降级路径 */
const minimalConfig = baseConfig({ seed: 'MINIMAL-RULES' });
for (const key of Object.keys(minimalConfig.rules.extended)) minimalConfig.rules.extended[key] = false;
for (const key of Object.keys(minimalConfig.rules.advanced)) minimalConfig.rules.advanced[key] = false;
const minimalState = generateWorld(minimalConfig);
const minimalEngine = createEngine(minimalState);
minimalEngine.advanceDays(360 * 3);
check(
  Object.values(minimalState.world.groups).every(
    (group) => Number.isFinite(group.valuation) && group.valuation >= 0,
  ),
  'all optional rules disabled must still produce a finite economy',
);
check(
  Object.values(minimalState.world.markets).every((market) => Number.isFinite(market.priceIndex)),
  'markets remain functional with optional rules off',
);

/* 9. 到达配置时长后自动结束 */
const endState = generateWorld(baseConfig({ seed: 'END-TEST', durationYears: 10 }));
const endEngine = createEngine(endState);
endEngine.advanceDays(360 * 10 + 5);
check(endState.clock.ended === true, 'game ends after configured duration');
check(endState.clock.tick === 360 * 10, 'game tick stops at total ticks');
check(endState.clock.paused === true, 'ended game is paused');

/* 10. 存档导出/导入往返 */
const exported = exportSaveJson(longState);
const imported = importSaveJson(exported);
check(imported.ok, `save export/import should succeed: ${imported.message}`);
if (imported.ok) {
  check(imported.state.clock.tick === longState.clock.tick, 'save/load preserves game tick');
  check(Object.keys(imported.state.world.companies).length === Object.keys(longState.world.companies).length, 'save/load preserves companies');
  check(imported.state.clock.paused === true, 'loaded world starts paused');
}
const badImport = importSaveJson('{not-json');
check(!badImport.ok, 'invalid save JSON rejected');

console.log(`\n✓ ${checks} assertions passed`);
console.log(`  Deterministic seed: TEST-SEED-ALPHA`);
console.log(`  15-year simulation: ${elapsed}ms`);
console.log(`  End state: ${Object.keys(longState.world.companies).length} companies, ${longState.world.events.length} events, tick ${longState.clock.tick}`);
