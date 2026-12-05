/**
 * 产业链与投入成本。
 * ------------------------------------------------------------------
 * 两条链路：
 * 1. 下游产值 → 上游中间品需求（次月进入市场撮合）；
 * 2. 上游价格 / 工资 / 价格水平 → 企业单位成本。
 *
 * 第一版是价值型投入产出，不追踪实物库存单位；它保证钢铁、能源、
 * 农产品等价格变化会真实传导到制造、食品与消费企业的损益。
 */
import { INDUSTRY_CHAINS } from '../data/economy.js';
import { INDUSTRY_BY_ID, INDUSTRIES } from '../data/industries.js';
import { clamp, roundTo } from '../core/format.js';
import { ruleEnabled } from '../data/settings.js';
import { managerCostMultiplier } from './managers.js';

/** 中间品需求相对下游产值的缩放，避免把简化模型放大成通胀螺旋。 */
export const INTERMEDIATE_PULL_SCALE = 0.34;

export function ensureSupplyChain(state) {
  state.world.supplyChain = state.world.supplyChain ?? {
    lastOutput: {},
    intermediateDemand: {},
    industryInputCost: {},
    lastUpdatedTick: 0,
  };
  state.world.supplyChain.lastOutput = state.world.supplyChain.lastOutput ?? {};
  state.world.supplyChain.intermediateDemand = state.world.supplyChain.intermediateDemand ?? {};
  state.world.supplyChain.industryInputCost = state.world.supplyChain.industryInputCost ?? {};
  return state.world.supplyChain;
}

/**
 * 在下个月市场撮合前调用：用上一个月的企业产出估算中间品需求，
 * 并更新每家企业的投入成本指数。
 */
export function updateSupplyChainMonth(state) {
  const chainState = ensureSupplyChain(state);
  const outputByIndustryCountry = {};
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active') continue;
    const key = `${company.countryId}:${company.industryId}`;
    const revenue = Math.max(0, company.monthly?.revenue ?? 0);
    outputByIndustryCountry[key] = (outputByIndustryCountry[key] ?? 0) + revenue;
  }
  chainState.lastOutput = outputByIndustryCountry;

  const intermediate = {};
  for (const [downstreamKey, output] of Object.entries(outputByIndustryCountry)) {
    const [countryId, industryId] = downstreamKey.split(':');
    const chain = INDUSTRY_CHAINS[industryId];
    if (!chain?.inputs?.length) continue;
    for (const input of chain.inputs) {
      const targetKey = `${countryId}:${input.industryId}`;
      intermediate[targetKey] =
        (intermediate[targetKey] ?? 0) +
        output * input.coefficient * INTERMEDIATE_PULL_SCALE;
    }
  }
  chainState.intermediateDemand = intermediate;

  for (const industry of INDUSTRIES) {
    const markets = Object.values(state.world.markets).filter((market) => market.industryId === industry.id);
    const averagePrice =
      markets.reduce((total, market) => total + market.priceIndex, 0) / Math.max(1, markets.length);
    chainState.industryInputCost[industry.id] = roundTo(averagePrice / 100, 4);
  }

  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active' || !company.costBase) continue;
    const chain = INDUSTRY_CHAINS[company.industryId];
    const country = state.world.countries[company.countryId];
    const region = state.world.regions[company.regionId];
    if (!chain || !country || !region) continue;
    let weight = 0;
    let weightedPrice = 0;
    for (const input of chain.inputs ?? []) {
      const market = state.world.markets[`${company.countryId}:${input.industryId}`];
      if (!market) continue;
      weight += input.coefficient;
      weightedPrice += market.priceIndex * input.coefficient;
    }
    const inputIndex = weight > 0 ? weightedPrice / weight / 100 : 1;
    const wageRatio = region.wageLevel / Math.max(1, company.costBase.wageLevel);
    const priceRatio = country.priceLevel / Math.max(1, company.costBase.priceLevel);
    const contractDiscount = (company.contracts ?? [])
      .filter((contract) => contract.status === 'active' && contract.type === 'supply')
      .reduce((total, contract) => total + (contract.discount ?? 0) * (contract.coverage ?? 0.2), 0);
    const managementPenalty = Math.max(0, (company.managementPenalty ?? 0));
    const procurementStyle = company.automationPreferences?.procurement ?? 'balanced';
    const procurementDiscount =
      procurementStyle === 'lowest' ? 0.008 : procurementStyle === 'stable' ? 0.003 : procurementStyle === 'local' ? 0.002 : 0;
    const rawCostIndex =
      (1 +
        (inputIndex - 1) * 0.54 +
        (wageRatio - 1) * 0.27 +
        (priceRatio - 1) * 0.12 +
        managementPenalty -
        procurementDiscount -
        Math.min(0.08, contractDiscount)) *
      managerCostMultiplier(company);
    company.inputCostIndex = roundTo(clamp(inputIndex, 0.7, 1.8), 4);
    company.costIndex = roundTo(clamp(rawCostIndex, 0.78, 1.65), 4);
    company.effectiveUnitCostRate = roundTo((company.unitCostRate ?? 0.6) * company.costIndex, 5);
    company.costBase = {
      ...company.costBase,
      inputIndex: roundTo(inputIndex, 4),
      totalIndex: company.costIndex,
      lastUpdatedTick: state.clock.tick,
    };
  }
  chainState.lastUpdatedTick = state.clock.tick;
  return chainState;
}

export function intermediateDemandFor(state, market) {
  if (!state.world.supplyChain) return 0;
  return Math.max(0, state.world.supplyChain.intermediateDemand?.[`${market.countryId}:${market.industryId}`] ?? 0);
}

export function industryInputCost(state, industryId) {
  return state.world.supplyChain?.industryInputCost?.[industryId] ?? 1;
}

/**
 * 产业链关联度：上游行业受到下游需求变化的敏感度。
 * 这一函数用于 UI 和 AI，不直接改写市场。
 */
export function downstreamLinkage(state, industryId) {
  let total = 0;
  for (const chain of Object.values(INDUSTRY_CHAINS)) {
    const input = chain.inputs.find((item) => item.industryId === industryId);
    if (input) total += input.coefficient;
  }
  return roundTo(total, 4);
}

export function industryChainFor(industryId) {
  return INDUSTRY_CHAINS[industryId] ?? null;
}

export function costShockPreview(state, industryId, priceChange = 0.1) {
  const downstream = Object.entries(INDUSTRY_CHAINS)
    .map(([id, chain]) => {
      const input = chain.inputs.find((item) => item.industryId === industryId);
      if (!input) return null;
      return {
        industryId: id,
        industry: INDUSTRY_BY_ID[id],
        coefficient: input.coefficient,
        costImpact: roundTo(input.coefficient * priceChange * 0.54, 4),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.costImpact - a.costImpact);
  return downstream;
}

export function supplyChainEnabled(state) {
  return ruleEnabled(state, 'supplyDemand') && ruleEnabled(state, 'companyOperations');
}
