/**
 * 市场撮合与企业月度经营。
 * ------------------------------------------------------------------
 * 供给端：每家企业把有限的全球产能分配到可进入的国家市场。
 * 需求端：区域 GDP、产业结构、消费能力、价格与信心共同形成需求。
 * 结算：市场在供需之间出清，价格缓慢趋近新的均衡；企业按实际销量
 * 记录收入、成本、物流、关税、利息和税。
 *
 * 这是一套「重点企业可服务市场」的抽象模型，不等同于国民经济核算。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRY_BY_ID, INDUSTRIES } from '../data/industries.js';
import { INDUSTRY_CHAINS } from '../data/economy.js';
import { getRegionsOfCountry } from '../data/regions.js';
import { ruleEnabled } from '../data/settings.js';
import { clamp, roundTo } from '../core/format.js';
import { effectDemandMultiplier } from './events.js';
import { interestDueForOwner } from './banking.js';
import { intermediateDemandFor } from './supplyChain.js';
import { companyMarketAppeal, consumerMarketFactor } from './consumer.js';
import { productPricePremium } from '../data/products.js';
import { recordTaxRevenue } from './fiscal.js';
import { portAccessFactor, recordTradeFlow } from './trade.js';

export const MIN_PRICE_INDEX = 68;
export const MAX_PRICE_INDEX = 172;
export const MARKET_HISTORY_LIMIT = 36;
export const COMPANY_HISTORY_LIMIT = 12;

/**
 * 产业可贸易性：金融、医疗服务需要本地网络，能源与矿产则更接近
 * 全球大宗商品。它决定没有海外足迹的企业能以多低成本跨境销售。
 */
const TRADABILITY = Object.freeze({
  energy: 0.82,
  mining: 0.9,
  agriculture: 0.66,
  food: 0.74,
  advanced: 0.94,
  technology: 0.88,
  finance: 0.32,
  logistics: 0.72,
  consumer: 0.7,
  pharma: 0.76,
});

export function marketKey(countryId, industryId) {
  return `${countryId}:${industryId}`;
}

export function ensureMarkets(state) {
  if (!state.world.markets) state.world.markets = {};
  for (const country of COUNTRIES) {
    for (const industry of INDUSTRIES) {
      const key = marketKey(country.id, industry.id);
      if (!state.world.markets[key]) {
        state.world.markets[key] = {
          id: key,
          countryId: country.id,
          industryId: industry.id,
          priceIndex: 100,
          previousPriceIndex: 100,
          priceAnchor: 100,
          priceChange: 0,
          demand: 0,
          supply: 0,
          sold: 0,
          soldValue: 0,
          shortfall: 0,
          utilization: 0,
          leaderGroupId: null,
          shareByGroup: {},
          shareByCompany: {},
          suppliers: 0,
          history: [],
          lastUpdatedTick: 0,
        };
      }
    }
  }
  return state.world.markets;
}

function seasonalFactor(industry, month) {
  const amplitude =
    industry.id === 'agriculture' || industry.id === 'food'
      ? 0.045
      : industry.id === 'consumer'
        ? 0.026
        : industry.id === 'energy'
          ? 0.035
          : 0.012;
  const phase = ((month - 1) / 12) * Math.PI * 2;
  const seasonal = Math.sin(phase - Math.PI / 2) * amplitude;
  return 1 + seasonal * (0.45 + industry.cyclicality * 0.55);
}

function computeMarketDemand(state, market, industry, country) {
  const regions = getRegionsOfCountry(country.id);
  let demand = 0;
  for (const region of regions) {
    const current = state.world.regions[region.id];
    if (!current) continue;
    const industryBias = current.industryBias[industry.id] ?? 0.8;
    const activity = 0.68 + (current.consumerPower / 100) * 0.46 + (current.infrastructure / 100) * 0.16;
    const resilience = 0.78 + (current.businessClimate / 100) * 0.3;
    demand +=
      current.gdp *
      (1000 / 12) *
      industry.demandFactor *
      industryBias *
      activity *
      resilience *
      consumerMarketFactor(state, current, industry);
  }

  const confidenceSensitivity = 0.1 + industry.elasticity * 0.42;
  const confidenceFactor = 1 + (country.consumerConfidence - 62) / 100 * confidenceSensitivity;
  const macroFactor = state.world.macro?.demandModifier ?? 1;
  const eventFactor = effectDemandMultiplier(state, industry.id);
  const season = seasonalFactor(industry, state.clock.month);
  const realPrice = market.priceIndex / Math.max(1, market.priceAnchor);
  const priceFactor = clamp(
    1 - industry.elasticity * (realPrice - 1),
    0.56,
    1.34,
  );
  const cycleStress = state.world.macro?.creditStress ?? 0;
  const stressPenalty = 1 - Math.min(0.24, cycleStress * 0.18);
  const consumptionTax = ruleEnabled(state, 'corporateTax') ? country.consumptionTax ?? 0 : 0;
  const finalShare = INDUSTRY_CHAINS[industry.id]?.finalShare ?? 0.5;
  const taxInclusivePricePenalty = 1 - consumptionTax * finalShare * 0.24;
  return Math.max(
    0,
    demand *
      confidenceFactor *
      macroFactor *
      eventFactor *
      season *
      priceFactor *
      stressPenalty *
      taxInclusivePricePenalty,
  );
}

function allianceAccessBoost(state, company, marketCountry) {
  if (!ruleEnabled(state, 'businessAlliances') || !state.world.alliances?.length) return 0;
  for (const alliance of state.world.alliances) {
    if (alliance.a !== company.groupId && alliance.b !== company.groupId) continue;
    const allyId = alliance.a === company.groupId ? alliance.b : alliance.a;
    const ally = state.world.groups[allyId];
    if (!ally) continue;
    if (ally.countryId === marketCountry.id) return 0.07;
    for (const companyId of ally.companyIds) {
      const allyCompany = state.world.companies[companyId];
      if (allyCompany?.status === 'active' && allyCompany.footprint?.includes(marketCountry.id)) {
        return 0.055;
      }
    }
  }
  return 0;
}

function accessMultiplier(state, company, marketCountry, industry) {
  if (marketCountry.id === company.countryId) return 1.12;
  if (!ruleEnabled(state, 'internationalTrade')) return 0;
  if (marketCountry.tradeStatus === 'closed') return 0.035;
  const openness = marketCountry.tradeOpenness;
  const policyPenalty = ruleEnabled(state, 'tradePolicy') ? 0.88 : 1;
  const allyBoost = allianceAccessBoost(state, company, marketCountry);
  const portFactor = portAccessFactor(state, marketCountry);
  if (company.footprint?.includes(marketCountry.id)) {
    return (
      (0.58 + openness * 0.3 + (industry?.id === 'finance' ? 0.06 : 0) + allyBoost) *
      policyPenalty *
      portFactor
    );
  }
  // 无本地网络时仍可出口，但可贸易性、物流和贸易制度会显著折价。
  const tradability = TRADABILITY[industry?.id] ?? 0.7;
  return ((0.08 + openness * 0.2) * tradability * policyPenalty + allyBoost * 0.5) * portFactor;
}

function computeTax(state, company, profitBeforeTax) {
  if (!ruleEnabled(state, 'corporateTax') || profitBeforeTax <= 0) return 0;
  const country = state.world.countries[company.countryId];
  return profitBeforeTax * (country?.taxRate ?? 0.22);
}

function fxGainLoss(state, company, foreignRevenue, foreignCountries) {
  if (!ruleEnabled(state, 'foreignExchange') || !foreignRevenue) return 0;
  const home = state.world.countries[company.countryId];
  if (!home) return 0;
  const averageForeign =
    foreignCountries.length > 0
      ? foreignCountries.reduce((total, countryId) => total + (state.world.countries[countryId]?.currencyChange ?? 0), 0) /
        foreignCountries.length
      : 0;
  // 本币升值时，海外收入折算回本币减少；反之外币升值则形成汇兑收益。
  return foreignRevenue * (averageForeign - (home.currencyChange ?? 0)) * 0.72;
}

/**
 * 执行一个月的市场撮合和企业经营结算。
 * @param {object} state
 * @param {{prime?: boolean}} options prime 用于新世界生成后的基准展示，不改变现金。
 */
export function runMarketCycle(state, options = {}) {
  const { prime = false } = options;
  ensureMarkets(state);
  const companies = Object.values(state.world.companies).filter((company) => company.status === 'active');
  const markets = state.world.markets;
  const industryTotals = Object.fromEntries(INDUSTRIES.map((industry) => [industry.id, 0]));

  // 1) 需求：所有市场先对当前价格与宏观状态作出反应。
  for (const market of Object.values(markets)) {
    const industry = INDUSTRY_BY_ID[market.industryId];
    const country = state.world.countries[market.countryId];
    if (!industry || !country) continue;
    market.previousPriceIndex = market.priceIndex;
    const finalDemand = computeMarketDemand(state, market, industry, country) * 0.94;
    const intermediateDemand = intermediateDemandFor(state, market);
    market.finalDemand = roundTo(finalDemand, 3);
    market.intermediateDemand = roundTo(intermediateDemand, 3);
    market.demand = roundTo(finalDemand + intermediateDemand, 3);
    market.supply = 0;
    market.sold = 0;
    market.soldValue = 0;
    market.shortfall = 0;
    market.shareByGroup = {};
    market.shareByCompany = {};
  }

  // 2) 产能分配：一家公司拥有全球产能，按需求权重进入可及市场。
  const allocations = new Map();
  const companyResults = new Map();
  for (const company of companies) {
    const industry = INDUSTRY_BY_ID[company.industryId];
    if (!industry) continue;
    const accessible = [];
    const tradeEnabled = ruleEnabled(state, 'internationalTrade');
    const candidateCountryIds = tradeEnabled
      ? COUNTRIES.map((country) => country.id)
      : (company.footprint ?? [company.countryId]);
    for (const countryId of candidateCountryIds) {
      const country = state.world.countries[countryId];
      const market = markets[marketKey(countryId, company.industryId)];
      if (!country || !market || market.demand <= 0.01) continue;
      const access = accessMultiplier(state, company, country, industry);
      if (access <= 0) continue;
      const appeal = companyMarketAppeal(state, company, industry, country.id);
      const weight = market.demand * access * appeal;
      accessible.push({ country, market, access, appeal, weight });
    }
    companyResults.set(company.id, {
      company,
      accessible,
      baseSold: 0,
      revenue: 0,
      domesticRevenue: 0,
      foreignRevenue: 0,
      foreignCountries: new Set(),
      logistics: 0,
      tariff: 0,
      consumptionTax: 0,
      allocations: [],
      utilization: 0,
    });
    if (!accessible.length) continue;
    const weightTotal = accessible.reduce((total, entry) => total + entry.weight, 0);
    const capacity = Math.max(0, company.production?.effectiveCapacity ?? company.capacity ?? 0);
    for (const entry of accessible) {
      const units = weightTotal > 0 ? (capacity * entry.weight) / weightTotal : 0;
      if (units <= 0) continue;
      entry.market.supply += units;
      entry.allocatedUnits = units;
      allocations.set(`${company.id}::${entry.market.id}`, units);
    }
  }

  // 3) 市场出清：供过于求时按供给比例分配销量；供不应求时保留缺口。
  for (const market of Object.values(markets)) {
    const supply = market.supply;
    const demand = market.demand;
    const cleared = Math.min(supply, demand);
    market.sold = roundTo(cleared, 3);
    market.shortfall = roundTo(Math.max(0, demand - supply), 3);
    market.utilization = supply > 0 ? clamp(cleared / supply, 0, 1) : 0;
    market.fillRatio = supply > 0 ? clamp(cleared / supply, 0, 1) : 0;
    market.suppliers = 0;
    // 撮合后的名义成交额使用本月开盘价。
    market.tradedPriceIndex = market.priceIndex;
  }

  for (const result of companyResults.values()) {
    const { company } = result;
    const industry = INDUSTRY_BY_ID[company.industryId];
    for (const entry of result.accessible) {
      const { market } = entry;
      const units = entry.allocatedUnits ?? 0;
      const soldUnits = market.supply > 0 ? units * market.fillRatio : 0;
      if (soldUnits <= 0) continue;
      const gross = soldUnits * (market.tradedPriceIndex / 100) * (company.pricePosition ?? 1) * productPricePremium(company.productId);
      const finalShare = INDUSTRY_CHAINS[industry.id]?.finalShare ?? 0.5;
      const consumptionTaxRate =
        !prime && ruleEnabled(state, 'corporateTax') ? entry.country.consumptionTax ?? 0 : 0;
      const consumptionTax = gross * finalShare * consumptionTaxRate;
      if (consumptionTax > 0) {
        result.consumptionTax += consumptionTax;
        recordTaxRevenue(state, entry.country.id, 'consumption', consumptionTax);
      }
      const foreign = entry.country.id !== company.countryId;
      if (foreign) {
        result.foreignRevenue += gross;
        result.foreignCountries.add(entry.country.id);
        const homeRegion = state.world.regions[company.regionId];
        const targetRegion = getRegionsOfCountry(entry.country.id)
          .slice()
          .sort((a, b) => b.businessClimate - a.businessClimate)[0];
        const targetRegionState = targetRegion ? state.world.regions[targetRegion.id] : null;
        const logisticsRate =
          0.018 +
          (homeRegion?.logisticsCost ?? 50) / 100 * 0.028 +
          (targetRegionState?.logisticsCost ?? 50) / 100 * 0.02;
        const tariffRate = ruleEnabled(state, 'internationalTrade')
          ? entry.country.tariffRate ?? 0.08
          : 0;
        result.logistics += gross * logisticsRate;
        result.tariff += gross * tariffRate;
        if (!prime && tariffRate > 0) {
          recordTaxRevenue(state, entry.country.id, 'tariff', gross * tariffRate);
        }
        if (!prime) {
          recordTradeFlow(state, {
            fromCountryId: company.countryId,
            toCountryId: entry.country.id,
            industryId: company.industryId,
            value: gross,
          });
        }
        market.shareByCompany[company.id] = (market.shareByCompany[company.id] ?? 0) + gross;
        market.shareByGroup[company.groupId] = (market.shareByGroup[company.groupId] ?? 0) + gross;
        market.soldValue += gross;
        market.suppliers += 1;
      } else {
        result.domesticRevenue += gross;
        market.shareByCompany[company.id] = (market.shareByCompany[company.id] ?? 0) + gross;
        market.shareByGroup[company.groupId] = (market.shareByGroup[company.groupId] ?? 0) + gross;
        market.soldValue += gross;
        market.suppliers += 1;
      }
      result.baseSold += soldUnits;
      result.revenue += gross;
      result.allocations.push({
        marketId: market.id,
        countryId: entry.country.id,
        units: soldUnits,
        revenue: gross,
      });
    }
  }

  // 4) 市场价格：根据真实供需缺口缓慢调整，避免暴涨暴跌。
  for (const market of Object.values(markets)) {
    const industry = INDUSTRY_BY_ID[market.industryId];
    if (!industry) continue;
    const balance = market.supply > 0 ? market.demand / market.supply : 2.2;
    const target = clamp(100 * balance ** 0.3, MIN_PRICE_INDEX + 6, MAX_PRICE_INDEX - 8);
    if (!prime) {
      const next = clamp(
        market.priceIndex + (target - market.priceIndex) * 0.28,
        MIN_PRICE_INDEX,
        MAX_PRICE_INDEX,
      );
      market.priceIndex = roundTo(next, 2);
      market.priceChange = roundTo(market.priceIndex / Math.max(1, market.previousPriceIndex) - 1, 4);
    } else {
      market.priceAnchor = 100;
      market.priceChange = 0;
    }
    market.suppliers = new Set(market.shareByCompany ? Object.keys(market.shareByCompany) : []).size;
    const totalShare = Object.values(market.shareByGroup).reduce((total, value) => total + value, 0);
    if (totalShare > 0) {
      market.shareByGroup = Object.fromEntries(
        Object.entries(market.shareByGroup).map(([groupId, value]) => [groupId, value / totalShare]),
      );
      market.shareByCompany = Object.fromEntries(
        Object.entries(market.shareByCompany).map(([companyId, value]) => [companyId, value / totalShare]),
      );
      const leader = Object.entries(market.shareByGroup).sort((a, b) => b[1] - a[1])[0];
      market.leaderGroupId = leader ? leader[0] : null;
    } else {
      market.leaderGroupId = null;
    }
    market.lastUpdatedTick = state.clock.tick;
    market.history.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      priceIndex: market.priceIndex,
      demand: roundTo(market.demand, 2),
      finalDemand: roundTo(market.finalDemand ?? market.demand, 2),
      intermediateDemand: roundTo(market.intermediateDemand ?? 0, 2),
      supply: roundTo(market.supply, 2),
      sold: roundTo(market.sold, 2),
      shortfall: roundTo(market.shortfall, 2),
    });
    if (market.history.length > MARKET_HISTORY_LIMIT) market.history.shift();
  }

  // 5) 企业损益表。
  for (const result of companyResults.values()) {
    const { company } = result;
    const industry = INDUSTRY_BY_ID[company.industryId];
    if (!industry) continue;
    const revenue = result.revenue;
    const effectiveCapacity = company.production?.effectiveCapacity ?? company.capacity;
    const utilization = effectiveCapacity > 0 ? clamp(result.baseSold / effectiveCapacity, 0, 1.1) : 0;
    const variableCosts = result.baseSold * (company.effectiveUnitCostRate ?? company.unitCostRate);
    const fixedCosts = company.capacity * company.fixedCostRate;
    const marketing = revenue * company.marketingRate;
    const rnd = revenue * company.rndRate;
    const interest = interestDueForOwner(state, 'company', company.id);
    const fx = fxGainLoss(state, company, result.foreignRevenue, [...result.foreignCountries]);
    const profitBeforeTax =
      revenue +
      fx -
      variableCosts -
      fixedCosts -
      marketing -
      rnd -
      result.logistics -
      result.tariff -
      revenue * 0.0004 -
      interest;
    const tax = computeTax(state, company, profitBeforeTax);
    if (!prime && tax > 0) recordTaxRevenue(state, company.countryId, 'corporate', tax);
    const netProfit = profitBeforeTax - tax;
    // 消费税是价外代收，不是企业成本；企业承担少量申报与合规成本。
    const taxCompliance = revenue * 0.0004;
    const costs =
      variableCosts +
      fixedCosts +
      marketing +
      rnd +
      result.logistics +
      result.tariff +
      taxCompliance +
      interest +
      tax;

    company.monthly = {
      revenue: roundTo(revenue, 2),
      domesticRevenue: roundTo(result.domesticRevenue, 2),
      foreignRevenue: roundTo(result.foreignRevenue, 2),
      variableCosts: roundTo(variableCosts, 2),
      fixedCosts: roundTo(fixedCosts, 2),
      marketing: roundTo(marketing, 2),
      rnd: roundTo(rnd, 2),
      logistics: roundTo(result.logistics, 2),
      tariff: roundTo(result.tariff, 2),
      consumptionTax: roundTo(result.consumptionTax, 2),
      taxCompliance: roundTo(revenue * 0.0004, 2),
      interest: roundTo(interest, 2),
      fx: roundTo(fx, 2),
      tax: roundTo(tax, 2),
      costs: roundTo(costs, 2),
      profit: roundTo(netProfit, 2),
      margin: revenue > 0 ? netProfit / revenue : 0,
      utilization: roundTo(utilization, 4),
      baseSold: roundTo(result.baseSold, 3),
      foreignMarkets: result.foreignCountries.size,
      pricePosition: company.pricePosition ?? 1,
      staffingRatio: company.staffingRatio ?? 1,
      wageBill: company.workforce?.wageBill ?? 0,
      effectiveCapacity: roundTo(effectiveCapacity, 2),
    };
    company.lastMonth = { ...company.monthly, year: state.clock.year, month: state.clock.month };
    company.utilization = company.monthly.utilization;
    company.marketShare = industryTotals[company.industryId] ?? 0;
    industryTotals[company.industryId] =
      (industryTotals[company.industryId] ?? 0) + Math.max(0, revenue);
    company.riskScore = roundTo(
      clamp(
        0.13 +
          (company.liabilities / Math.max(1, company.assets)) * 0.72 +
          (company.monthly.margin < 0 ? 0.22 : 0) +
          (1 - utilization) * 0.28 +
          Math.max(0, 0.9 - (company.staffingRatio ?? 1)) * 0.22,
        0,
        1,
      ),
      3,
    );
    if (netProfit < 0 || company.equity <= 0) company.distressMonths = (company.distressMonths ?? 0) + 1;
    else company.distressMonths = Math.max(0, (company.distressMonths ?? 0) - 1);

    if (!prime) {
      company.cash = roundTo((company.cash ?? 0) + netProfit, 2);
      company.equity = roundTo((company.equity ?? company.assets - company.liabilities) + netProfit, 2);
      company.history.push({
        tick: state.clock.tick,
        year: state.clock.year,
        month: state.clock.month,
        revenue: company.monthly.revenue,
        profit: company.monthly.profit,
      });
      if (company.history.length > COMPANY_HISTORY_LIMIT) company.history.shift();
      const months = Math.min(COMPANY_HISTORY_LIMIT, company.history.length);
      const ttmRevenue = company.history.reduce((total, item) => total + item.revenue, 0);
      const ttmProfit = company.history.reduce((total, item) => total + item.profit, 0);
      company.ttm = {
        revenue: roundTo(ttmRevenue, 2),
        profit: roundTo(ttmProfit, 2),
        months,
        annualizedRevenue: roundTo((ttmRevenue / Math.max(1, months)) * 12, 2),
        annualizedProfit: roundTo((ttmProfit / Math.max(1, months)) * 12, 2),
      };
    } else {
      company.ttm = {
        revenue: roundTo(revenue * 12, 2),
        profit: roundTo(netProfit * 12, 2),
        months: 1,
        annualizedRevenue: roundTo(revenue * 12, 2),
        annualizedProfit: roundTo(netProfit * 12, 2),
        proForma: true,
      };
      company.history = [
        {
          tick: 0,
          year: state.clock.year,
          month: state.clock.month,
          revenue: company.monthly.revenue,
          profit: company.monthly.profit,
          proForma: true,
        },
      ];
    }
  }

  // 6) 将行业收入汇总为企业的市场份额。
  for (const company of companies) {
    company.marketShare = industryTotals[company.industryId] > 0
      ? roundTo(company.monthly.revenue / industryTotals[company.industryId], 4)
      : 0;
  }

  // 7) 行业景气指数，供市场页面与 AI 使用。
  for (const industry of INDUSTRIES) {
    const marketsOfIndustry = INDUSTRIES.length
      ? Object.values(markets).filter((market) => market.industryId === industry.id)
      : [];
    const totalDemand = marketsOfIndustry.reduce((total, market) => total + market.demand, 0);
    const totalSupply = marketsOfIndustry.reduce((total, market) => total + market.supply, 0);
    const totalSold = marketsOfIndustry.reduce((total, market) => total + market.sold, 0);
    industryTotals[`${industry.id}:demand`] = totalDemand;
    industryTotals[`${industry.id}:supply`] = totalSupply;
    industryTotals[`${industry.id}:sold`] = totalSold;
  }
  state.world.industrySnapshot = industryTotals;

  return {
    allocations,
    companyResults,
    industryTotals,
  };
}

/**
 * 新世界生成后的基准经济快照：计算预估需求、市场份额与估值，
 * 但不移动现金。这样 UI 在时间开始前就能显示可信的经营数字。
 */
export function runPrimeMarketCycle(state) {
  return runMarketCycle(state, { prime: true });
}

export function computeMarketOverview(state) {
  const markets = Object.values(state.world.markets ?? {});
  const sold = markets.reduce((total, market) => total + market.soldValue, 0);
  const demand = markets.reduce((total, market) => total + market.demand, 0);
  const supply = markets.reduce((total, market) => total + market.supply, 0);
  const avgPrice =
    markets.length > 0 ? markets.reduce((total, market) => total + market.priceIndex, 0) / markets.length : 100;
  return {
    soldValue: sold,
    demandValue: demand,
    supplyValue: supply,
    utilization: supply > 0 ? sold / supply : 0,
    averagePrice: avgPrice,
    openGapCount: markets.filter((market) => market.shortfall > market.demand * 0.08).length,
    oversupplyCount: markets.filter((market) => market.supply > market.demand * 1.16).length,
  };
}

export function regionIndustryOpportunity(state, regionId, industryId) {
  const region = state.world.regions[regionId];
  if (!region) return null;
  const country = state.world.countries[region.countryId];
  const market = state.world.markets[marketKey(region.countryId, industryId)];
  const industry = INDUSTRY_BY_ID[industryId];
  if (!country || !market || !industry) return null;
  const bias = region.industryBias[industryId] ?? 0.8;
  const gap = market.supply > 0 ? market.demand / market.supply : 2;
  const costScore =
    1 -
    (region.wageLevel / 100) * 0.35 -
    (region.logisticsCost / 100) * 0.18 -
    (region.corruption / 100) * 0.12 +
    (region.businessClimate / 100) * 0.25;
  const opportunity = clamp(bias * 0.4 + gap * 0.28 + costScore * 0.32, 0, 1.4);
  return {
    market,
    industry,
    country,
    region,
    gap,
    opportunityScore: Math.round(opportunity * 100),
    priceIndex: market.priceIndex,
    demand: market.demand,
    supply: market.supply,
  };
}
