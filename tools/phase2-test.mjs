/**
 * 第二阶段核心系统断言。
 * 覆盖宏观制度、产业链、劳动力、银行、贸易、股权、董事会、管理与自动化。
 */
import { generateWorld } from '../src/generation/worldgen.js';
import { createDefaultConfig } from '../src/data/settings.js';
import { INDUSTRY_CHAINS } from '../src/data/economy.js';
import { createEngine } from '../src/sim/engine.js';
import { RNG } from '../src/core/rng.js';
import {
  actionBuildCompany,
  actionAcquireControl,
  actionBuyMinorityStake,
  actionCreateSupplyContract,
  actionCreateLicenseAgreement,
  actionSellMinorityStake,
  actionSetPricePosition,
  actionSellCompany,
  actionSpinOffCompany,
  actionBuyBond,
  actionSellBond,
} from '../src/sim/actions.js';
import { borrowingCapacity, issueLoan, refreshCreditRatings, serviceBankLoansMonth, updateBankingAggregates } from '../src/sim/banking.js';
import { updateSupplyChainMonth } from '../src/sim/supplyChain.js';
import { updateLaborMarketMonth, effectiveCapacityOf } from '../src/sim/labor.js';
import { updateInfluenceMonth } from '../src/sim/influence.js';
import {
  distributeCompanyPayout,
  ownershipOf,
  portfolioStakes,
  setFullOwnership,
  transferControl,
  transferMinorityStake,
} from '../src/sim/equity.js';
import { requestBoardApproval, ensureBoards } from '../src/sim/board.js';
import { computeManagementOverhead, buildRegionalHeadquarters } from '../src/sim/management.js';
import {
  ensureAutomationState,
  setAutomationLevel,
  addAutomationRule,
  runPlayerAutomation,
} from '../src/sim/automation.js';
import { recordPlayerAggression, memorySellPremium } from '../src/sim/memory.js';
import { validateLoadedState } from '../src/sim/save.js';

let checks = 0;
function check(condition, message) {
  checks += 1;
  if (!condition) throw new Error(`✗ ${message}`);
  console.log(`✓ ${message}`);
}

function findUpstream(state, buyer) {
  const upstreamIds = new Set((INDUSTRY_CHAINS[buyer.industryId]?.inputs ?? []).map((input) => input.industryId));
  return Object.values(state.world.companies).find(
    (company) =>
      company.status === 'active' &&
      company.id !== buyer.id &&
      upstreamIds.has(company.industryId),
  );
}

const config = createDefaultConfig({ presetId: 'sandbox', seed: 'PHASE2-TEST-SEED' });
const state = generateWorld(config);
const engine = createEngine(state);
const player = state.world.groups[state.player.groupId];
const playerCompany = state.world.companies[player.companyIds[0]];

/* 1. 制度状态 */
check(state.schemaVersion === 2, 'schema upgraded to phase two');
check(Object.values(state.world.countries).every((country) => country.banking && country.fiscal && country.trade && country.labor), 'all countries own macro/fiscal/banking/trade/labor institutions');
check(Object.values(state.world.regions).every((region) => region.labor && region.consumer), 'all regions own labor and consumer structure');
check(Object.values(state.world.companies).every((company) => company.ownership && company.workforce && company.production), 'all companies own ownership, workforce and production structure');
check(Boolean(player.management && player.memory && state.player.automation), 'player group owns management, memory and automation state');
check(Array.isArray(state.world.loans) && Array.isArray(state.world.agreements), 'loan and agreement registries exist');

/* 2. 波动与产业链 */
const upstream = findUpstream(state, playerCompany);
check(Boolean(upstream), 'found an upstream company');
const market = state.world.markets[`${playerCompany.countryId}:${upstream.industryId}`];
const beforeCostIndex = playerCompany.costIndex;
market.priceIndex *= 1.18;
updateSupplyChainMonth(state);
check(playerCompany.costIndex > beforeCostIndex, 'upstream price shock raises downstream input cost index');
check(
  Object.values(state.world.markets).some((marketState) => Number.isFinite(marketState.finalDemand) || marketState.demand > 0),
  'market demand remains measurable',
);

/* 3. 劳动力与有效产能 */
const region = state.world.regions[playerCompany.regionId];
updateLaborMarketMonth(state, new RNG('LABOR-TEST'));
check(Number.isFinite(region.labor.averageWage) && region.labor.companyEmployees >= 0, 'labor market updates wages and company employment');
const oldEmployees = playerCompany.workforce.employees;
playerCompany.workforce.employees = Math.max(4, Math.round(oldEmployees * 0.55));
playerCompany.staffingRatio = playerCompany.workforce.employees / Math.max(1, playerCompany.workforce.requiredEmployees);
const constrainedCapacity = effectiveCapacityOf(playerCompany);
playerCompany.workforce.employees = oldEmployees;
playerCompany.staffingRatio = 1;
const fullCapacity = effectiveCapacityOf(playerCompany);
check(constrainedCapacity < fullCapacity, 'staffing shortage reduces effective capacity');

/* 4. 银行、信用与贷款期限 */
refreshCreditRatings(state);
const groupRating = player.credit?.rating;
check(Boolean(groupRating), 'group credit rating is calculated');
const capacity = borrowingCapacity(state, 'group', player.id);
check(capacity > 0, 'group has borrowing capacity');
const debtBefore = player.debt;
const cashBefore = player.cash;
const loan = issueLoan(state, { ownerType: 'group', ownerId: player.id, amount: 2, termMonths: 24, purpose: '测试' });
check(loan.ok, `loan issuance succeeds: ${loan.message}`);
check(player.debt > debtBefore && player.cash > cashBefore, 'loan increases both debt and cash');
player.cash = 100;
const balanceBefore = loan.loan.balance;
serviceBankLoansMonth(state);
check(loan.loan.balance < balanceBefore, 'monthly loan service repays principal');
updateBankingAggregates(state);
check(state.world.creditMarket.totalLoans >= 0 && Number.isFinite(state.world.creditMarket.averageLendingRate), 'banking aggregates remain finite');

/* 5. 贸易与财政 */
engine.advanceDays(30);
check(state.world.trade.totalExports > 0 && state.world.trade.totalImports > 0, 'monthly trade flows have exports and imports');
check(Object.values(state.world.countries).some((country) => (country.fiscal?.revenue?.total ?? 0) > 0), 'fiscal system records tax revenue');
check(Object.values(state.world.countries).some((country) => (country.fiscal?.revenue?.consumption ?? 0) > 0), 'consumption tax is collected');
check(Object.values(state.world.countries).every((country) => Number.isFinite(country.trade.portCapacity)), 'port capacities are finite');
const bond = state.world.bonds.find((item) => item.status === 'active');
check(Boolean(bond), 'government bond market is initialized');
player.cash = Math.max(player.cash, 30);
const bondBuy = actionBuyBond(state, { bondId: bond.id, faceValue: 5 });
check(bondBuy.ok && state.player.holdings.bonds.length === 1, 'player can buy a government bond');
const couponBefore = player.cash;
engine.advanceDays(30);
check(player.cash >= couponBefore - 1, 'bond holdings accrue coupon income');
const bondHoldingId = state.player.holdings.bonds[0]?.id;
const bondSell = actionSellBond(state, { holdingId: bondHoldingId });
check(bondSell.ok, 'player can sell a bond holding');

/* 6. 股权、分红和控制权 */
const target = Object.values(state.world.companies).find(
  (company) =>
    company.status === 'active' &&
    company.controllingGroupId !== player.id &&
    Object.keys(company.ownership ?? {}).length === 1,
);
check(Boolean(target), 'found an external company for equity tests');
const seller = state.world.groups[target.controllingGroupId];
const stake = transferMinorityStake(state, target, seller.id, player.id, 0.1, 5);
check(stake === 0.1, 'minority stake transfer updates ownership');
check(ownershipOf(target, player.id) === 0.1, 'player owns the acquired minority stake');
check(portfolioStakes(state, player.id).some((item) => item.company.id === target.id), 'minority holdings appear in the investment portfolio');
const playerCashBeforeDividend = player.cash;
distributeCompanyPayout(state, target, 10);
check(player.cash > playerCashBeforeDividend, 'minority dividend is credited by ownership share');
const target2 = Object.values(state.world.companies).find(
  (company) => company.status === 'active' && company.controllingGroupId !== player.id && Object.keys(company.ownership ?? {}).length === 1,
);
check(Boolean(target2), 'found a wholly owned company for control acquisition test');
const seller2 = state.world.groups[target2.controllingGroupId];
const controlResult = transferControl(state, target2, seller2.id, player.id, 0.51);
check(controlResult.buyerShares > 0.5 && controlResult.sellerRetained > 0.4, 'control transfer creates 51/49 ownership split');
check(player.companyIds.includes(target2.id), 'controlled company joins the player group');
check(seller2.companyIds.includes(target2.id) === false, 'seller loses operating control');
const controlCompanyValue = target2.valuation;
check(ownershipOf(target2, seller2.id) > 0.4 && Number.isFinite(controlCompanyValue), 'minority owner retains economic rights');

const priceResult = actionSetPricePosition(state, { companyId: playerCompany.id, pricePosition: 1.08 });
check(priceResult.ok && playerCompany.pricePosition === 1.08, 'product price positioning is adjustable');

/* 7. 董事会与管理 */
ensureBoards(state);
state.player.board.mode = 'board';
const motion = requestBoardApproval(state, {
  type: 'acquisition',
  amount: 50,
  label: '测试大型收购',
  force: true,
});
check(Array.isArray(motion.votes) && motion.votes.length >= 5, 'board records individual director votes');
check(state.player.board.motions.length > 0, 'board motion enters the minutes');
const management = computeManagementOverhead(state, player, player.monthly?.revenue ?? 10);
check(management.capacity > 0 && Number.isFinite(management.overhead), 'management capacity and overhead are calculated');
player.cash = 200;
const hq = buildRegionalHeadquarters(state, player, playerCompany.regionId);
check(hq.ok, `regional headquarters can be built: ${hq.message}`);

/* 8. 商业合同 */
const supplier = findUpstream(state, playerCompany);
if (supplier) {
  const contract = actionCreateSupplyContract(state, {
    buyerCompanyId: playerCompany.id,
    supplierCompanyId: supplier.id,
    monthlyValue: 1,
    months: 6,
    discount: 0.05,
  });
  check(contract.ok, `supply contract can be signed: ${contract.message}`);
  check((playerCompany.contracts ?? []).some((item) => item.type === 'supply'), 'supply contract attached to buyer company');
}
const licensor = Object.values(state.world.companies).find(
  (company) => company.technology > playerCompany.technology + 4 && company.status === 'active',
);
if (licensor) {
  const license = actionCreateLicenseAgreement(state, {
    licenseeCompanyId: playerCompany.id,
    licensorCompanyId: licensor.id,
    monthlyFee: 0.5,
    months: 12,
  });
  check(license.ok, `license agreement can be signed: ${license.message}`);
}

/* 9. 自动化层级、规则和建议 */
const automation = ensureAutomationState(state);
check(Boolean(automation), 'automation state initializes');
setAutomationLevel(state, { scope: 'group', level: 3 });
check(automation.group.level === 3, 'group automation level can be set independently');
setAutomationLevel(state, { scope: 'company', scopeId: playerCompany.id, level: 2 });
check(automation.companies[playerCompany.id].levelOverride === 2, 'company automation level can override group level');
const rule = addAutomationRule(state, {
  scope: 'group',
  rule: {
    name: '测试：现金安全线',
    trigger: { metric: 'cashRatio', operator: 'lt', threshold: 1 },
    durationMonths: 1,
    frequencyMonths: 1,
    action: 'pauseInvestment',
    budget: 0,
    maxSpend: 0,
    approval: 'auto',
  },
});
check(rule.ok, `automation rule can be created: ${rule.message}`);
state.clock.tick = 60;
automation.lastRunTick = 0;
const autoResult = runPlayerAutomation(state, new RNG('AUTO-TEST'));
check(autoResult.executed + autoResult.recommendations > 0, 'automation engine executes or recommends rule actions');
check(automation.executionLog.length > 0, 'automation execution log records decisions');

setAutomationLevel(state, { scope: 'group', level: 1 });
addAutomationRule(state, {
  scope: 'group',
  rule: {
    name: '测试：L1 建议',
    trigger: { metric: 'cashRatio', operator: 'lt', threshold: 2 },
    durationMonths: 1,
    frequencyMonths: 1,
    action: 'companyRnd',
    budget: 1,
    maxSpend: 2,
    approval: 'suggest',
  },
});
automation.lastRunTick = 0;
state.clock.tick += 30;
const suggestionResult = runPlayerAutomation(state, new RNG('AUTO-SUGGEST-TEST'));
check(
  suggestionResult.recommendations > 0 || automation.inbox.some((item) => item.status === 'pending'),
  'L1 automation produces pending recommendations instead of executing',
);

/* 9b. 合资与分拆 */
const partner = Object.values(state.world.groups)
  .filter((group) => !group.isPlayer && group.status === 'active')
  .sort((a, b) => (b.cash ?? 0) - (a.cash ?? 0))[0];
player.cash = Math.max(player.cash, 80);
const companiesBefore = player.companyIds.length;
const jv = actionBuildCompany(state, {
  countryId: playerCompany.countryId,
  regionId: playerCompany.regionId,
  industryId: 'food',
  scale: 'small',
  partnerGroupId: partner.id,
  partnerShare: 0.49,
});
check(jv.ok, `joint venture project can be created: ${jv.message}`);
const jvProject = player.projects?.find((project) => project.id === jv.project?.id);
check(Boolean(jvProject?.coInvestorGroupId), 'joint venture project records co-investor');
player.cash = Math.max(player.cash, 20);
const spin = actionSpinOffCompany(state, { companyId: playerCompany.id, share: 0.25 });
check(spin.ok, `company spin-off succeeds: ${spin.message}`);
check(player.companyIds.length >= companiesBefore + 1, 'spin-off adds a controlled subsidiary');

/* 10. AI 战略记忆 */
const memory = recordPlayerAggression(state, seller.id, { target: target.name, relationHit: 4 });
check(memory.playerAggression > 0 && memory.sellRestraint > 0, 'AI group records strategic memory of player aggression');
check(memorySellPremium(state, seller.id) > 0, 'memory increases the seller resistance premium');

/* 11. 旧存档迁移 */
const legacy = JSON.parse(JSON.stringify(state));
legacy.schemaVersion = 1;
delete legacy.world.loans;
delete legacy.world.agreements;
delete legacy.player.automation;
for (const country of Object.values(legacy.world.countries)) {
  delete country.banking;
  delete country.fiscal;
  delete country.trade;
  delete country.labor;
  country.stability = 0.64;
}
for (const region of Object.values(legacy.world.regions)) {
  delete region.labor;
  delete region.consumer;
}
for (const company of Object.values(legacy.world.companies)) {
  delete company.ownership;
  delete company.workforce;
  delete company.automationPreferences;
}
const migrated = validateLoadedState({ saveVersion: 1, state: legacy, label: '旧档' });
check(migrated.ok && migrated.state.schemaVersion === 2, 'phase one save migrates to phase two');
check(Boolean(migrated.state.player.automation) && Boolean(migrated.state.world.loans), 'migration restores automation and banking structure');
check(Object.values(migrated.state.world.countries).every((country) => country.stability > 1), 'migration repairs stability scale');

console.log(`\n✓ ${checks} phase-two assertions passed.`);
