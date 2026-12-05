/**
 * AI 集团决策。
 * ------------------------------------------------------------------
 * AI 不是装饰：每月会有部分集团评估建厂、市场扩张、研发、区域投资和
 * 收购机会，并以现金、负债、风格和世界景气度约束行动。
 * 决策使用「评分 + 加权随机」，既保持风格差异，又避免完全可预测。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../data/industries.js';
import { getRegionsOfCountry } from '../data/regions.js';
import {
  AI_DIFFICULTY_BY_ID,
  DIFFICULTY_BY_ID,
  ruleEnabled,
} from '../data/settings.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import {
  estimateNewCompanyBaseCost,
  startCapacityProject,
  startMarketExpansionProject,
  startNewCompanyProject,
} from './projects.js';
import { addRegionalInfluence } from './influence.js';
import { pushEvent } from './events.js';
import {
  borrowingCapacity,
  issueLoan,
} from './banking.js';
import { setFullOwnership, transferMinorityStake, ownershipOf } from './equity.js';
import { decayGroupMemoryMonth, memoryDefensiveCashReserve, recordCooperation, recordMarketEntry } from './memory.js';

function activeProjects(group) {
  return (group.projects ?? []).filter((project) => project.completeTick > 0);
}

function availableCash(state, group) {
  const difficulty = DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
  const defensiveReserve = memoryDefensiveCashReserve(state, group);
  const reserve =
    Math.max(2.2, group.valuation * 0.07 + group.companyIds.length * 0.5 + defensiveReserve) *
    difficulty.costPressure;
  return Math.max(0, group.cash - reserve);
}

function canStartProject(state, group) {
  return activeProjects(group).length < 2 && group.companyIds.length + activeProjects(group).length < 9;
}

function scheduleNext(state, group, rng) {
  const ai = state.config.ai;
  const intervalBase = rng.int(7, 17);
  const speed = clamp(ai.expansion * 0.6 + ai.investment * 0.4, 0.4, 2);
  const months = clamp(Math.round(intervalBase / speed), 4, 22);
  group.aiNextActionTick = state.clock.tick + months * 30;
}

function pickRegion(state, countryId, industryId, rng) {
  const regions = getRegionsOfCountry(countryId)
    .map((region) => state.world.regions[region.id])
    .filter(Boolean);
  return rng.weighted(regions, (region) => {
    const bias = region.industryBias?.[industryId] ?? 0.8;
    return 0.25 + bias * 2 + region.businessClimate / 70 + region.infrastructure / 130;
  });
}

function marketGap(state, countryId, industryId) {
  const market = state.world.markets[`${countryId}:${industryId}`];
  if (!market) return 0;
  const demand = Math.max(0.1, market.demand);
  const supply = Math.max(0.1, market.supply);
  return demand / supply;
}

function refreshAIStrategy(state, group) {
  const current = group.strategy;
  if (current && group.strategyUpdatedTick && state.clock.tick - group.strategyUpdatedTick < 12 * 30) return current;
  const preferred = group.preferredIndustries ?? [];
  const debtRatio = group.assets > 0 ? (group.debt ?? 0) / group.assets : 1;
  const defensive = (group.memory?.playerAggression ?? 0) > 1 || debtRatio > 0.46;
  let focusIndustry = preferred[0] ?? 'technology';
  let bestGap = -Infinity;
  for (const industryId of preferred.length ? preferred : ['technology']) {
    const market = state.world.markets?.[`${group.countryId}:${industryId}`];
    const gap = market?.supply > 0 ? market.demand / market.supply : 1;
    if (gap > bestGap) {
      bestGap = gap;
      focusIndustry = industryId;
    }
  }
  const focusCountry =
    group.overseasAppetite * state.config.ai.overseas > 0.55 && state.clock.tick > 360
      ? COUNTRIES
          .map((country) => ({
            id: country.id,
            gap: Object.values(state.world.markets ?? {})
              .filter((market) => market.countryId === country.id)
              .reduce((total, market) => total + (market.supply > 0 ? market.demand / market.supply : 1), 0),
          }))
          .sort((a, b) => b.gap - a.gap)[0]?.id ?? group.countryId
      : group.countryId;
  group.strategy = {
    focusIndustry,
    focusCountry,
    posture: defensive ? 'defensive' : 'expand',
    horizonYears: group.valuation > 1200 ? 8 : 5,
    targetValuation: Math.round((group.valuation ?? 100) * (defensive ? 1.35 : 1.8)),
    thesis: defensive ? '保护现金流，等待资产价格回落' : '用核心产业与海外市场换取长期规模',
    updatedTick: state.clock.tick,
  };
  group.strategyUpdatedTick = state.clock.tick;
  return group.strategy;
}

function bestIndustryOpportunity(state, group, rng) {
  const stylePreferred = group.preferredIndustries ?? [];
  const candidates = [];
  for (const country of COUNTRIES) {
    const home = country.id === group.countryId;
    const overseasWillingness = group.overseasAppetite * state.config.ai.overseas;
    if (!home && rng.next() > clamp(overseasWillingness * 0.9, 0.08, 0.85)) continue;
    for (const industry of INDUSTRIES) {
      const gap = marketGap(state, country.id, industry.id);
      const styleFit = stylePreferred.includes(industry.id) ? 1.35 : 0.9;
      const countryFit = country.tradeOpenness * 0.2 + (home ? 0.5 : 0);
      const region = pickRegion(state, country.id, industry.id, rng);
      const climate = (region?.businessClimate ?? 50) / 100;
      const wagePenalty = (region?.wageLevel ?? 60) / 140;
      const score =
        Math.max(0.4, gap - 0.55) *
        styleFit *
        (0.65 + climate * 0.55 - wagePenalty * 0.12) *
        (0.8 + countryFit) *
        (0.8 + rng.next() * 0.65) *
        (home ? 1.35 : 1) *
        (group.strategy?.focusIndustry === industry.id ? 1.22 : 1) *
        (group.strategy?.focusCountry === country.id ? 1.12 : 1) *
        (group.strategy?.posture === 'defensive' && !home ? 0.82 : 1);
      candidates.push({ country, industry, region, gap, score });
    }
  }
  return candidates.sort((a, b) => b.score - a.score)[0];
}

function decisionBuild(state, group, rng, aggression) {
  if (group.companyIds.length + activeProjects(group).length >= 8) return false;
  const opportunity = bestIndustryOpportunity(state, group, rng);
  if (!opportunity) return false;
  const cash = availableCash(state, group);
  const scale = cash > 18 ? 'standard' : 'small';
  const baseCost = estimateNewCompanyBaseCost(state, {
    countryId: opportunity.country.id,
    regionId: opportunity.region.id,
    industryId: opportunity.industry.id,
    scale,
  });
  if (baseCost == null) return false;
  const executionQuality = AI_DIFFICULTY_BY_ID[state.config.ai.difficulty]?.efficiency ?? 1;
  const cost = baseCost * rng.range(0.9, 1.15) * (1.03 - executionQuality * 0.025);
  if (cost > cash) return false;
  if (opportunity.gap < 0.82 + (1 - group.riskTolerance) * 0.25) return false;
  group.cash = roundTo(group.cash - cost, 2);
  startNewCompanyProject(
    state,
    group,
    {
      countryId: opportunity.country.id,
      regionId: opportunity.region.id,
      industryId: opportunity.industry.id,
      investment: roundTo(cost * 0.94, 2),
    },
    rng.int(2, 4),
  );
  group.lastAction = {
    type: 'build',
    label: `在${opportunity.country.name}筹建${opportunity.industry.shortName}子公司`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'build', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  return true;
}

function decisionExpandMarket(state, group, rng) {
  if (!ruleEnabled(state, 'internationalTrade')) return false;
  const cash = availableCash(state, group);
  const companies = group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company?.status === 'active' && (company.footprint?.length ?? 1) < 6);
  if (!companies.length) return false;
  const company = rng.pick(companies);
  if (!company) return false;
  const candidates = [];
  for (const country of COUNTRIES) {
    if (company.footprint.includes(country.id)) continue;
    const gap = marketGap(state, country.id, company.industryId);
    const openness = country.tradeOpenness;
    const score = Math.max(0.2, gap - 0.6) * 0.8 + openness * 0.7 + rng.range(0, 0.5);
    candidates.push({ country, gap, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const target = candidates[0];
  if (!target) return false;
  const cost = roundTo(1.1 + company.assets * 0.012 + rng.range(0.4, 1.4), 2);
  if (cost > cash) return false;
  if (target.gap < 0.84 && rng.next() > 0.35) return false;
  group.cash = roundTo(group.cash - cost, 2);
  startMarketExpansionProject(
    state,
    group,
    {
      companyId: company.id,
      countryId: target.country.id,
      cost,
    },
    rng.int(1, 3),
  );
  group.lastAction = {
    type: 'expand',
    label: `推动${company.name}进入${target.country.name}`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'expand', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  recordMarketEntry(state, group.id, {
    countryId: target.country.id,
    industryId: company.industryId,
    target: company.name,
    text: `${group.name}将${company.name}推进${target.country.name}市场，管理层把这视为长期布局。`,
  });
  return true;
}

function decisionResearch(state, group, rng) {
  const companies = group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company?.status === 'active' && company.technology < 94);
  if (!companies.length) return false;
  const company = rng.weighted(companies, (item) => 0.5 + item.capacity / 20 + (100 - item.technology) / 70);
  const cost = roundTo(Math.max(0.5, (company.monthly?.revenue ?? 1) * 0.055 + rng.range(0.2, 1.4)), 2);
  const cash = availableCash(state, group);
  if (cost > cash) return false;
  const quality = AI_DIFFICULTY_BY_ID[state.config.ai.difficulty]?.efficiency ?? 1;
  const techGain = rng.range(0.7, 2.8) * (0.7 + group.rndAppetite * 0.7) * quality;
  company.technology = roundTo(clamp(company.technology + techGain, 5, 99), 1);
  company.quality = roundTo(clamp(company.quality + techGain * 0.55, 5, 99), 1);
  company.capacity = roundTo(company.capacity * (1 + techGain * 0.004), 2);
  company.upgradeLevel = (company.upgradeLevel ?? 0) + 1;
  group.cash = roundTo(group.cash - cost, 2);
  group.lastAction = {
    type: 'rnd',
    label: `追加${company.name}的研发预算`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'rnd', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  return true;
}

function decisionAcquire(state, group, rng) {
  if (!ruleEnabled(state, 'mergers')) return false;
  const cash = availableCash(state, group);
  const candidates = Object.values(state.world.companies).filter((company) => {
    if (
      company.status !== 'active' ||
      company.isPlayerOwned ||
      company.controllingGroupId === group.id ||
      company.controllingGroupId === state.player?.groupId
    ) {
      return false;
    }
    if (ownershipOf(company, state.player?.groupId) > 0.0001) return false;
    const outsideOwners = Object.keys(company.ownership ?? {}).filter(
      (ownerId) => ownerId !== company.controllingGroupId,
    );
    if (outsideOwners.length > 0) return false;
    const seller = state.world.groups[company.controllingGroupId];
    if (!seller || seller.isPlayer) return false;
    const price = company.askingPrice ?? company.valuation * 1.16;
    const quality = AI_DIFFICULTY_BY_ID[state.config.ai.difficulty]?.efficiency ?? 1;
    return price < cash * (0.78 + quality * 0.06) && price < group.valuation * 0.34;
  });
  if (!candidates.length) return false;
  const target = rng.weighted(candidates, (company) => {
    const distressed = company.distressMonths > 0 || company.forSale;
    const styleFit = (group.preferredIndustries ?? []).includes(company.industryId) ? 1.5 : 1;
    return (distressed ? 3 : 0.6) * styleFit * (0.5 + (company.valuation ?? 0) / 300);
  });
  if (!target) return false;
  const seller = state.world.groups[target.controllingGroupId ?? target.groupId];
  const price = roundTo(target.askingPrice ?? target.valuation * rng.range(1.12, 1.22), 2);
  if (!seller || price > cash) return false;
  group.cash = roundTo(group.cash - price, 2);
  seller.cash = roundTo(seller.cash + price, 2);
  seller.companyIds = seller.companyIds.filter((companyId) => companyId !== target.id);
  setFullOwnership(state, target, group.id);
  target.forSale = false;
  target.askingPrice = null;
  target.ownershipChangedTick = state.clock.tick;
  group.companyIds.push(target.id);
  group.relations[seller.id] = clamp((group.relations[seller.id] ?? 0) - 12, -100, 100);
  seller.relations[group.id] = clamp((seller.relations[group.id] ?? 0) - 15, -100, 100);
  state.world.stats.acquisitions = (state.world.stats.acquisitions ?? 0) + 1;
  group.lastAction = {
    type: 'acquire',
    label: `收购${target.name}`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'acquire', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  pushEvent(state, {
    type: 'acquisition',
    severity: 'neutral',
    headline: `${group.name}收购${target.name}`,
    body: `交易对价约 ${formatMoney(price)}。${seller.name}出售资产以改善资产负债表，${group.name}则扩大了在${INDUSTRY_BY_ID[target.industryId]?.shortName ?? '该产业'}的布局。`,
    tags: ['并购', INDUSTRY_BY_ID[target.industryId]?.shortName ?? '产业'],
    groupIds: [group.id, seller.id],
    companyIds: [target.id],
    countryIds: [target.countryId],
    industryIds: [target.industryId],
  });
  return true;
}

function decisionRegionalInvestment(state, group, rng) {
  if (!canStartProject(state, group)) return false;
  const cash = availableCash(state, group);
  const cost = Math.min(cash, roundTo(rng.range(1.4, 4.2), 1));
  if (cost < 1.2) return false;
  const candidates = Object.values(state.world.regions).filter(
    (region) => region.countryId === group.countryId || group.overseasAppetite > 0.35,
  );
  const region = rng.weighted(candidates, (item) => 0.2 + item.gdp / 1200 + (100 - item.corruption) / 120);
  if (!region) return false;
  const kind = rng.pick(['infrastructure', 'training', 'sanitation']);
  const gain = 0.6 + Math.sqrt(cost) * 0.72;
  if (kind === 'infrastructure') region.infrastructure = clamp(region.infrastructure + gain, 5, 99);
  if (kind === 'training') region.training = clamp(region.training + gain, 5, 99);
  if (kind === 'sanitation') region.sanitation = clamp(region.sanitation + gain, 5, 99);
  region.development = region.development ?? {};
  if (kind === 'infrastructure') region.development.infrastructureInvestment += cost;
  if (kind === 'training') region.development.trainingInvestment += cost;
  if (kind === 'sanitation') region.development.healthInvestment += cost;
  addRegionalInfluence(state, group.id, region.id, cost * 9);
  group.cash = roundTo(group.cash - cost, 2);
  group.lastAction = {
    type: 'region-invest',
    label: `向${region.name}投入${kind === 'infrastructure' ? '基础设施' : kind === 'training' ? '职业培训' : '公共卫生'}`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'region-invest', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  return true;
}

function decisionBorrow(state, group, rng) {
  if (!ruleEnabled(state, 'bankLoans')) return false;
  const capacity = borrowingCapacity(state, 'group', group.id);
  if (capacity < 3) return false;
  const amount = roundTo(Math.min(capacity, Math.max(3, group.valuation * rng.range(0.04, 0.1))), 1);
  const result = issueLoan(state, {
    ownerType: 'group',
    ownerId: group.id,
    amount,
    termMonths: rng.pick([24, 36, 60]),
    purpose: group.memory?.playerAggression ? '防御性现金储备' : '集团扩张',
  });
  if (!result.ok) return false;
  group.lastAction = { type: 'borrow', label: `新增 ${formatMoney(amount)} 银行授信`, tick: state.clock.tick };
  return true;
}

function decisionBuyMinorityStake(state, group, rng) {
  if (!ruleEnabled(state, 'stockMarket') && !ruleEnabled(state, 'mergers')) return false;
  const cash = availableCash(state, group);
  if (cash < 2.5) return false;
  const candidates = Object.values(state.world.companies).filter(
    (company) =>
      company.status === 'active' &&
      !group.companyIds.includes(company.id) &&
      company.controllingGroupId !== group.id &&
      (company.valuation ?? 0) > 0,
  );
  if (!candidates.length) return false;
  const target = rng.weighted(candidates, (company) => {
    const fit = group.preferredIndustries?.includes(company.industryId) ? 1.8 : 1;
    const discount = 1 - Math.min(0.5, Math.abs((company.monthly?.margin ?? 0) - 0.08));
    return fit * discount * (0.5 + Math.min(1.5, cash / 20));
  });
  if (!target) return false;
  const seller = state.world.groups[target.controllingGroupId];
  if (!seller) return false;
  const stake = clamp(cash / Math.max(1, target.valuation) * 0.12, 0.015, 0.08);
  const price = roundTo(Math.max(target.valuation * 1.04, (target.equity ?? 0) * 0.8) * stake, 2);
  if (price > cash || price < 0.8) return false;
  group.cash = roundTo(group.cash - price, 2);
  seller.cash = roundTo(seller.cash + price, 2);
  const actual = transferMinorityStake(state, target, seller.id, group.id, stake, price);
  if (actual <= 0) {
    group.cash = roundTo(group.cash + price, 2);
    seller.cash = roundTo(seller.cash - price, 2);
    return false;
  }
  group.lastAction = {
    type: 'equity',
    label: `入股${target.name} ${(actual * 100).toFixed(1)}%`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'equity', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  return true;
}

function decisionDivest(state, group, rng) {
  const companies = group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter(
      (company) =>
        company?.status === 'active' &&
        !company.forSale &&
        ((company.monthly?.margin ?? 0) < -0.02 || (company.distressMonths ?? 0) >= 2) &&
        rng.next() < 0.28,
    );
  if (!companies.length) return false;
  const target = rng.pick(companies);
  if (!target) return false;
  target.forSale = true;
  target.askingPrice = roundTo((target.valuation ?? 0) * rng.range(0.82, 0.98), 2);
  target.forSaleSinceTick = state.clock.tick;
  group.lastAction = {
    type: 'divest',
    label: `将${target.name}列入待售资产`,
    tick: state.clock.tick,
  };
  group.history.push({ tick: state.clock.tick, type: 'divest', summary: group.lastAction.label });
  if (group.history.length > 40) group.history.shift();
  pushEvent(state, {
    type: 'acquisition',
    severity: 'warning',
    headline: `${group.name}考虑出售${target.name}`,
    body: `${target.name}近期盈利承压，${group.name}正在评估资产组合。该企业已进入待售名单，市场将出现新的并购机会。`,
    tags: ['资产出售', '业务重组', target.name],
    groupIds: [group.id],
    companyIds: [target.id],
    countryIds: [target.countryId],
    industryIds: [target.industryId],
  });
  return true;
}

function adjustAIPricing(state, group, rng) {
  const companies = group.companyIds
    .map((id) => state.world.companies[id])
    .filter((company) => company?.status === 'active');
  if (!companies.length) return false;
  const company = rng.pick(companies);
  const utilization = company.utilization ?? 0.75;
  const managerMarketing = company.manager?.skills?.marketing ?? 0.5;
  const direction = utilization > 0.9 ? 1 : (company.monthly?.margin ?? 0) < 0.04 ? -1 : rng.next() > 0.7 ? 1 : 0;
  if (!direction) return false;
  const current = company.pricePosition ?? 1;
  company.pricePosition = roundTo(clamp(current + direction * (0.012 + managerMarketing * 0.018), 0.82, 1.28), 3);
  company.priceHistory = company.priceHistory ?? [];
  company.priceHistory.push({ tick: state.clock.tick, position: company.pricePosition });
  if (company.priceHistory.length > 24) company.priceHistory.shift();
  return true;
}

function allianceCountOf(state, groupId) {
  return state.world.alliances.filter(
    (alliance) => alliance.a === groupId || alliance.b === groupId,
  ).length;
}

function maybeFormAlliance(state, group, rng) {
  if (!ruleEnabled(state, 'businessAlliances')) return;
  const memoryUrge = group.memory?.allianceSeeking ?? 0;
  if (group.cooperation < 0.35 || rng.next() > 0.02 * state.config.ai.cooperation + memoryUrge * 0.012) return;
  if (allianceCountOf(state, group.id) >= 3) return;
  const candidates = Object.values(state.world.groups).filter(
    (other) =>
      other.id !== group.id &&
      other.status === 'active' &&
      !other.isPlayer &&
      (group.relations[other.id] ?? 0) > 18 &&
      allianceCountOf(state, other.id) < 3 &&
      !state.world.alliances.some(
        (alliance) =>
          (alliance.a === group.id && alliance.b === other.id) ||
          (alliance.b === group.id && alliance.a === other.id),
      ),
  );
  if (!candidates.length) return;
  const other = rng.pick(candidates);
  state.world.alliances.push({
    id: `alliance-${state.world.alliances.length + 1}`,
    a: group.id,
    b: other.id,
    sinceTick: state.clock.tick,
    sinceYear: state.clock.year,
    type: '商业联盟',
    terms: '共享部分渠道信息，降低双方在第三国的进入摩擦。',
  });
  group.relations[other.id] = clamp((group.relations[other.id] ?? 0) + 12, -100, 100);
  other.relations[group.id] = clamp((other.relations[group.id] ?? 0) + 12, -100, 100);
  recordCooperation(state, group.id, { target: other.name, text: `${group.name}与${other.name}建立商业联盟，共享渠道与第三国市场信息。` });
  recordCooperation(state, other.id, { target: group.name, text: `${other.name}与${group.name}建立商业联盟，降低竞争摩擦。` });
  pushEvent(state, {
    type: 'group',
    severity: 'positive',
    headline: `${group.name}与${other.name}结成商业联盟`,
    body: '双方将在渠道、采购与第三国市场开发上共享部分资源。联盟不改变控制权，但会降低竞争摩擦。',
    tags: ['商业联盟', '合作'],
    groupIds: [group.id, other.id],
  });
}

function maybeDriftRelations(state, group, rng) {
  if (!group.relations) group.relations = {};
  const others = Object.values(state.world.groups).filter((other) => other.id !== group.id && other.status === 'active');
  for (const other of others) {
    const sameCountry = other.countryId === group.countryId;
    const drift = sameCountry ? rng.range(-0.7, 0.25) : rng.range(-0.08, 0.28);
    group.relations[other.id] = clamp((group.relations[other.id] ?? 0) + drift, -100, 100);
  }
}

/**
 * 每月运行一次 AI 决策。
 */
export function runAIMonth(state, rng) {
  const aiDifficulty = AI_DIFFICULTY_BY_ID[state.config.ai.difficulty] ?? AI_DIFFICULTY_BY_ID.standard;
  const difficulty = DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
  const aggression = aiDifficulty.aggression * difficulty.aiAggression;
  const groups = Object.values(state.world.groups)
    .filter((group) => !group.isPlayer && group.status === 'active')
    .sort((a, b) => a.id.localeCompare(b.id));
  let decisions = 0;
  for (const group of groups) {
    refreshAIStrategy(state, group);
    maybeDriftRelations(state, group, rng);
    maybeFormAlliance(state, group, rng);
    adjustAIPricing(state, group, rng);
    if (group.aiNextActionTick == null) {
      group.aiNextActionTick = state.clock.tick + 30 + (groups.indexOf(group) % 7) * 30;
      continue;
    }
    if (state.clock.tick < group.aiNextActionTick) continue;
    let acted = false;
    const cash = availableCash(state, group);
    if (cash < 1.5 && rng.next() < 0.2 * aggression * group.riskTolerance) {
      acted = decisionBorrow(state, group, rng);
    }
    // 并购不需要新建项目名额；即使集团已很庞大，也可能继续整合资产。
    if (
      !acted &&
      cash > 2 &&
      rng.next() < clamp(group.acquisitionAppetite * state.config.ai.acquisition * aggression * 0.75, 0.05, 0.85)
    ) {
      acted = decisionAcquire(state, group, rng);
    }
    if (!acted && cash > 2.5 && rng.next() < 0.1 + group.cooperation * 0.1) {
      acted = decisionBuyMinorityStake(state, group, rng);
    }
    if (!acted && rng.next() < 0.05) {
      acted = decisionDivest(state, group, rng);
    }
    if (!acted && canStartProject(state, group) && cash > 2) {
      const options = [
        {
          id: 'build',
          weight:
            1.1 *
            group.expansionAppetite *
            state.config.ai.expansion *
            aggression *
            (0.7 + rng.next() * 0.8),
          run: () => decisionBuild(state, group, rng, aggression),
        },
        {
          id: 'expand',
          weight:
            0.85 *
            group.expansionAppetite *
            state.config.ai.expansion *
            aggression *
            (0.7 + rng.next() * 0.9),
          run: () => decisionExpandMarket(state, group, rng),
        },
        {
          id: 'rnd',
          weight: 0.85 * group.rndAppetite * state.config.ai.rnd * (0.6 + rng.next()),
          run: () => decisionResearch(state, group, rng),
        },
        {
          id: 'region',
          weight: 0.38 * group.cooperation * state.config.ai.cooperation * (0.6 + rng.next()),
          run: () => decisionRegionalInvestment(state, group, rng),
        },
      ];
      const viable = options.filter((option) => option.weight > 0);
      const chosen = rng.weighted(viable, (option) => option.weight);
      if (chosen) acted = chosen.run();
      if (!acted) {
        for (const option of rng.shuffle(viable)) {
          if (option.id === chosen?.id) continue;
          if (option.run()) {
            acted = true;
            break;
          }
        }
      }
    }
    if (!acted && cash > 1.5) {
      acted = decisionResearch(state, group, rng);
    }
    if (acted) decisions += 1;
    scheduleNext(state, group, rng);
  }
  decayGroupMemoryMonth(state);
  return { decisions };
}

export function runPlayerAllianceProposals(state) {
  // 预留：玩家联盟提案由 actions.js 调用，这里只集中描述 AI 的接受逻辑。
  return null;
}
