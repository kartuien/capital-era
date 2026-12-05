/**
 * 可复现的随机世界生成器。
 * ------------------------------------------------------------------
 * 生成顺序固定：区域动态参数 → 国家宏观状态 → AI 集团 → 企业 →
 * 家族 → 初始影响力 → 市场基准。
 * 禁止使用 Math.random()；所有随机值来自同一由种子派生的 RNG。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { REGIONS, REGION_BY_ID, getRegionsOfCountry } from '../data/regions.js';

import { INDUSTRIES, INDUSTRY_BY_ID, INDUSTRY_IDS } from '../data/industries.js';
import {
  AI_DIFFICULTY_BY_ID,
  AI_TUNING_ITEMS,
  DIFFICULTY_BY_ID,
  GENERATION_MODE_BY_ID,
  START_BY_ID,
  createDefaultConfig,
  resolveRules,
} from '../data/settings.js';
import { seedIntroDecision } from '../sim/decisions.js';
import { chooseProductForCompany } from '../data/products.js';
import { ensureHaoliyou } from '../sim/haoliyou.js';
import {
  COMPANY_PERSONALITIES,
  COMPANY_NOUNS,
  COMPANY_PREFIXES,
  FAMILY_ROLES,
  GIVEN_NAMES,
  GROUP_GOALS,
  GROUP_NAME_PARTS,
  GROUP_STYLES,
} from '../data/names.js';
import { GROUP_SYMBOLS, countryBrand } from '../data/branding.js';
import { RNG } from '../core/rng.js';
import { createClock } from '../core/date.js';
import { clamp, roundTo } from '../core/format.js';
import { primeEconomy } from '../sim/economy.js';
import { initializePhaseTwo, PHASE_TWO_SCHEMA_VERSION } from '../sim/institutions.js';

const SCHEMA_VERSION = PHASE_TWO_SCHEMA_VERSION;
const COUNTRY_START_SCALE = Object.freeze({
  guguji: 1,
  zhuzhu: 1.12,
  houhu: 1.52,
  rong: 0.74,
  niulanxi: 1.02,
  yingjili: 1.0,
  tangyuan: 1.14,
});
const COUNTRY_COST_FACTOR = Object.freeze({
  guguji: 0.9,
  zhuzhu: 0.74,
  houhu: 1.18,
  rong: 1.1,
  niulanxi: 1.04,
  yingjili: 1.05,
  tangyuan: 1.03,
});

function clamp01(value) {
  return clamp(value, 0, 1);
}

function pickWeighted(rng, items, getWeight) {
  return rng.weighted(items, getWeight);
}

function randomGivenName(rng, countryId) {
  return rng.pick(GIVEN_NAMES[countryId] ?? GIVEN_NAMES.tangyuan);
}

function personName(rng, countryId, familyName) {
  return `${randomGivenName(rng, countryId)}·${familyName}`;
}

function uniqueCompanyName(rng, countryId, industryId, usedNames, preferredPrefix = null) {
  const prefixes = COMPANY_PREFIXES[countryId] ?? COMPANY_PREFIXES.tangyuan;
  const nouns = COMPANY_NOUNS[industryId] ?? ['实业'];
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const prefix = preferredPrefix && attempt < 3 ? preferredPrefix : rng.pick(prefixes);
    const noun = rng.pick(nouns);
    const suffix = attempt > 20 ? ['', '合股', '新纪', '联营', '二号'][attempt % 5] : '';
    const name = `${prefix}${noun}${suffix}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  let index = 2;
  while (usedNames.has(`${preferredPrefix ?? prefixes[0]}${nouns[0]} ${index}`)) index += 1;
  const fallback = `${preferredPrefix ?? prefixes[0]}${nouns[0]} ${index}`;
  usedNames.add(fallback);
  return fallback;
}

function groupShortName(name) {
  return String(name)
    .replace(/集团|控股|实业|资本|工业|商社|贸易|公司/g, '')
    .trim()
    .slice(0, 4) || String(name).slice(0, 2);
}

function initRegions(config, rng) {
  const mode = GENERATION_MODE_BY_ID[config.basic.generationMode] ?? GENERATION_MODE_BY_ID.balanced;
  const macroRegions = {};
  for (const region of REGIONS) {
    const country = COUNTRY_BY_ID[region.countryId];
    const isResource = region.resources > 65;
    const growthNoise = rng.range(-0.035, 0.035) * mode.growth;
    const governanceNoise = rng.range(-3.5, 3.5);
    const population = roundTo(region.population * rng.jitter(0.025) * (1 + growthNoise * 0.2), 3);
    const gdpMultiplier = rng.jitter(0.06) * mode.growth;
    const resourceMultiplier = isResource
      ? 1 + (mode.resource - 1) * 0.8
      : 1 + (mode.resource - 1) * 0.12;
    const infrastructure = clamp(roundTo(region.infrastructure + rng.range(-4, 4) + (mode.growth - 1) * 12), 12, 98);
    const businessClimate = clamp(
      roundTo(
        region.businessClimate +
          governanceNoise * 0.5 +
          (country.governance - 0.6) * 10 +
          rng.range(-2, 2),
      ),
      10,
      98,
    );
    const corruption = clamp(roundTo(region.corruption + rng.range(-4, 4) - (businessClimate - region.businessClimate) * 0.2), 3, 92);
    const laborForce = roundTo(region.laborForce * (population / region.population), 3);
    const skill = clamp(roundTo(region.skill + rng.range(-3, 3) + (mode.growth - 1) * 6), 12, 98);
    const technology = clamp(roundTo(region.technology + rng.range(-3.5, 3.5) + (mode.growth - 1) * 8), 10, 99);
    const potential = clamp(roundTo(region.potential + rng.range(-3, 3) + (100 - infrastructure) * 0.04), 18, 97);

    macroRegions[region.id] = {
      id: region.id,
      countryId: region.countryId,
      contested: Boolean(region.contested),
      ownerCountryId: region.initialOwnerId ?? region.countryId,
      rivalCountryId: region.rivalCountryId ?? null,
      strategicValue: region.strategicValue ?? 1,
      name: region.name,
      capital: region.capital,
      type: region.type,
      tagline: region.tagline,
      description: region.description,
      population,
      gdp: roundTo(region.gdp * gdpMultiplier, 2),
      laborForce,
      unemployment: clamp(roundTo(region.unemployment + rng.range(-0.7, 0.7) + (country.stability < 0.6 ? 0.4 : 0)), 2.2, 18),
      skill,
      technology,
      infrastructure,
      consumerPower: clamp(roundTo(region.consumerPower + rng.range(-3, 3) + (mode.growth - 1) * 8), 15, 98),
      resources: clamp(roundTo(region.resources * resourceMultiplier + rng.range(-2, 2)), 2, 100),
      landCost: clamp(roundTo(region.landCost + rng.range(-3, 3)), 8, 100),
      wageLevel: clamp(roundTo(region.wageLevel + rng.range(-2.5, 2.5)), 15, 99),
      logisticsCost: clamp(roundTo(region.logisticsCost + rng.range(-4, 4) - (infrastructure - region.infrastructure) * 0.15), 8, 96),
      businessClimate,
      potential,
      corruption,
      sanitation: clamp(roundTo(region.sanitation + rng.range(-4, 4) + (country.health - 0.6) * 8), 12, 98),
      training: clamp(roundTo(region.training + rng.range(-3.5, 3.5) + (country.education - 0.6) * 8), 12, 98),
      resourceTypes: [...region.resourceTypes],
      specialties: [...region.specialties],
      industryBias: { ...region.industryBias },
      priceLevel: 100,
      propertyIndex: roundTo(65 + region.landCost * 0.72 + region.businessClimate * 0.18, 1),
      consumerConfidence: clamp(roundTo(country.consumerConfidence + rng.range(-5, 5)), 22, 92),
      influence: {},
      development: {
        infrastructureInvestment: 0,
        trainingInvestment: 0,
        healthInvestment: 0,
        marketingInvestment: 0,
      },
      history: [],
      lastUpdatedTick: 0,
      map: { ...region.map },
      countryBaseline: {
        inflationTarget: country.inflationTarget,
        longTermGrowth: country.longTermGrowth,
      },
      news: [],
    };
  }
  return macroRegions;
}

function initCountries(config, rng, regions) {
  const countries = {};
  for (const country of COUNTRIES) {
    const ownRegions = regions && Object.values(regions).filter((region) => region.countryId === country.id && !region.contested);
    const gdp = ownRegions?.reduce((total, region) => total + region.gdp, 0) ?? 0;
    const population = ownRegions?.reduce((total, region) => total + region.population, 0) ?? 0;
    const inflation = clamp(country.inflationTarget * rng.jitter(0.12), 0.004, 0.16);
    const policyRate = clamp(country.policyRate * rng.jitter(0.08), 0.018, 0.19);
    countries[country.id] = {
      id: country.id,
      name: country.name,
      gdp: roundTo(gdp, 2),
      population: roundTo(population, 3),
      inflation,
      policyRate,
      taxRate: country.corporateTax,
      tariffRate: country.tariffRate,
      tradeOpenness: country.tradeOpenness,
      governance: country.governance,
      corruption: country.corruption,
      // 动态国家状态统一使用 0–100；静态定义中的 stability 使用 0–1。
      stability: roundTo(country.stability * 100, 1),
      consumerConfidence: country.consumerConfidence,
      longTermGrowth: country.longTermGrowth,
      currencyRate: roundTo(1 + rng.range(-0.055, 0.055), 4),
      currencyChange: 0,
      priceLevel: 100,
      policyMood: rng.pick(['neutral', 'proBusiness', 'tightening']),
      stockIndex: 1000,
      stockChange: 0,
      crisisDepth: 0,
      tradeStatus: 'normal',
      lastPolicyTick: 0,
      history: [],
      news: [],
    };
  }
  return countries;
}

function buildGroupNamePool(countryId, rng) {
  const parts = GROUP_NAME_PARTS[countryId] ?? GROUP_NAME_PARTS.tangyuan;
  return rng.shuffle(parts.roots).map((root, index) => `${root}${parts.suffixes[index % parts.suffixes.length]}`);
}

function chooseBrandSymbol(countryId, styleId = '', name = '') {
  const styleBias = {
    industrialist: ['gear', 'tower', 'gate'],
    financier: ['diamond', 'orbit', 'compass'],
    innovator: ['orbit', 'lantern', 'diamond'],
    merchant: ['anchor', 'compass', 'gate'],
    steward: ['tower', 'crown', 'lantern'],
    raider: ['wing', 'diamond', 'compass'],
  }[styleId] ?? GROUP_SYMBOLS;
  const source = `${countryId}:${styleId}:${name}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return styleBias[(hash >>> 0) % styleBias.length];
}

function chooseGroupRegion(rng, countryId, style) {
  const regions = getRegionsOfCountry(countryId);
  return pickWeighted(rng, regions, (region) => {
    const preferred = style?.preferred ?? [];
    const bias = preferred.reduce((total, industryId) => total + (region.industryBias[industryId] ?? 0), 0);
    return 1 + region.businessClimate / 28 + bias * 0.8 + region.gdp / 1200;
  });
}

function createAIGroups(config, rng, countries) {
  const groups = [];
  const usedNames = new Set([config.basic.groupName]);
  for (const country of COUNTRIES) {
    const namePool = buildGroupNamePool(country.id, rng);
    for (let index = 0; index < config.ai.groupsPerCountry; index += 1) {
      let name = namePool[index];
      if (!name || usedNames.has(name)) {
        name = `${namePool[index % namePool.length]}${index > namePool.length - 1 ? '合股' : ''}`;
      }
      let suffix = 1;
      while (usedNames.has(name)) {
        suffix += 1;
        name = `${namePool[index % namePool.length]} ${suffix}`;
      }
      usedNames.add(name);
      const style = GROUP_STYLES[(index + Math.floor(rng.next() * GROUP_STYLES.length)) % GROUP_STYLES.length];
      const seat = chooseGroupRegion(rng, country.id, style);
      const scale = COUNTRY_START_SCALE[country.id] ?? 1;
      const netWorthTarget =
        scale *
        rng.range(105, 285) *
        (style.id === 'steward' ? 0.9 : style.id === 'raider' ? 0.92 : 1) *
        (0.94 + country.governance * 0.1);
      const foundedYear = config.basic.startYear - rng.int(6, 72);
      const managementQuality = clamp(
        Math.round(
          48 +
            country.education * 25 +
            country.governance * 12 +
            rng.range(-8, 8) +
            (AI_DIFFICULTY_BY_ID[config.ai.difficulty]?.efficiency - 1 || 0) * 15,
        ),
        28,
        97,
      );
      const ceo = personName(rng, country.id, rng.pick(GROUP_NAME_PARTS[country.id].roots));
      groups.push({
        id: `grp-${country.id}-${index + 1}`,
        name,
        countryId: country.id,
        regionId: seat.id,
        isPlayer: false,
        emblem: (name.match(/[\u4e00-\u9fa5]/)?.[0] ?? name.slice(0, 1)),
        brandSymbol: chooseBrandSymbol(country.id, style.id, name),
        brandPattern: countryBrand(country.id).pattern,
        color: country.color,
        styleId: style.id,
        styleName: style.name,
        styleDescription: style.description,
        philosophy: style.description,
        preferredIndustries: [...style.preferred],
        riskTolerance: clamp01(style.risk * config.ai.risk * 0.56),
        overseasAppetite: clamp01(style.overseas * config.ai.overseas * 0.55),
        acquisitionAppetite: clamp01(style.acquisition * config.ai.acquisition * 0.58),
        cooperation: clamp01(style.cooperation * config.ai.cooperation * 0.6),
        rndAppetite: clamp01(style.rnd * config.ai.rnd * 0.6),
        expansionAppetite: clamp01(style.expansion * config.ai.expansion * 0.62),
        goal: rng.pick(GROUP_GOALS),
        ceo,
        foundedYear,
        managementQuality,
        cash: 0,
        debt: 0,
        companyIds: [],
        projects: [],
        relations: {},
        metrics: {
          revenue: 0,
          profit: 0,
          margin: 0,
          employees: 0,
          influence: 0,
          markets: 0,
          companies: 0,
        },
        monthly: { revenue: 0, costs: 0, profit: 0, interest: 0, tax: 0, net: 0 },
        ttm: { revenue: 0, profit: 0 },
        valuation: netWorthTarget,
        netWorthTarget,
        sharePrice: 0,
        shares: rng.int(40, 180) * 1_000_000,
        lastActionTick: 0,
        status: 'active',
        history: [],
        news: [],
      });
    }
  }

  for (const group of groups) {
    for (const other of groups) {
      if (other.id === group.id) continue;
      const sameCountry = other.countryId === group.countryId;
      group.relations[other.id] = clamp(
        Math.round(rng.range(-12, 14) + (sameCountry ? 8 : -2)),
        -40,
        40,
      );
    }
  }
  return groups;
}

function generateCompanyFinancials({
  rng,
  group,
  country,
  region,
  industry,
  assets,
  isPlayerOwned = false,
  config,
}) {
  const efficiencyBase =
    0.38 +
    region.skill / 260 +
    region.training / 340 +
    region.technology / 500 +
    (100 - region.corruption) / 900 +
    (100 - region.logisticsCost) / 950 -
    region.wageLevel / 520;
  const efficiency = clamp(efficiencyBase * rng.jitter(0.06), 0.44, 0.9);
  const unitCostRate = clamp(
    0.67 -
      efficiency * 0.15 +
      region.wageLevel / 100 * 0.04 +
      region.logisticsCost / 100 * 0.03 +
      region.corruption / 100 * 0.025 +
      (100 - region.businessClimate) / 100 * 0.025 +
      (config.difficulty === 'tycoon' ? 0.012 : 0),
    0.43,
    0.8,
  );
  const fixedCostRate = clamp(0.055 + industry.capitalIntensity * 0.026 + rng.range(0, 0.03), 0.06, 0.17);
  const marketingRate = clamp(industry.marketingIntensity * rng.range(0.75, 1.35), 0.005, 0.16);
  const rndRate = clamp(industry.rdIntensity * (group.rndAppetite ?? 0.4) * rng.range(0.7, 1.3), 0.005, 0.19);
  const capacity = roundTo(Math.max(1.2, assets * rng.range(0.23, 0.29)), 2);
  const brand = clamp(Math.round(43 + assets * 0.13 + rng.range(-7, 12) + (isPlayerOwned ? 2 : 0)), 20, 96);
  const quality = clamp(Math.round(46 + industry.capitalIntensity * 9 + region.skill * 0.26 + rng.range(-8, 8)), 22, 97);
  const technology = clamp(Math.round(42 + industry.rdIntensity * 120 + region.technology * 0.22 + rng.range(-7, 9)), 20, 97);
  const debt = assets * rng.range(0.055, 0.16);
  const cash = assets * rng.range(0.035, 0.09);
  const employees = Math.max(18, Math.round(capacity * (industry.capitalIntensity > 1 ? 18 : 24) * (1.35 - region.skill / 150)));
  return {
    id: '',
    name: '',
    groupId: group.id,
    countryId: country.id,
    regionId: region.id,
    industryId: industry.id,
    foundedYear: config.basic.startYear - rng.int(1, 48),
    status: 'active',
    isPlayerOwned,
    listed: false,
    assets: roundTo(assets, 2),
    liabilities: roundTo(debt, 2),
    equity: roundTo(assets - debt, 2),
    cash: roundTo(cash, 2),
    valuation: 0,
    capacity,
    nominalCapacity: capacity,
    productId: '',
    quality,
    brand,
    technology,
    efficiency: roundTo(efficiency, 3),
    unitCostRate: roundTo(unitCostRate, 4),
    fixedCostRate: roundTo(fixedCostRate, 4),
    marketingRate: roundTo(marketingRate, 4),
    rndRate: roundTo(rndRate, 4),
    employees,
    footprint: [country.id],
    utilization: 0.78,
    marketShare: 0,
    monthly: {
      revenue: 0,
      costs: 0,
      variableCosts: 0,
      fixedCosts: 0,
      marketing: 0,
      rnd: 0,
      logistics: 0,
      tariff: 0,
      interest: 0,
      tax: 0,
      profit: 0,
    },
    ttm: { revenue: 0, profit: 0 },
    lastMonth: null,
    distressMonths: 0,
    riskScore: 0,
    personality: rng.pick(COMPANY_PERSONALITIES),
    ceo: personName(rng, country.id, rng.pick(GROUP_NAME_PARTS[country.id].roots)),
    history: [],
    news: [],
    upgradeLevel: 0,
  };
}

function computeIndustryDemandWeights() {
  const totals = Object.fromEntries(INDUSTRIES.map((industry) => [industry.id, 0]));
  for (const region of REGIONS) {
    for (const industry of INDUSTRIES) {
      totals[industry.id] +=
        region.gdp *
        industry.demandFactor *
        (region.industryBias[industry.id] ?? 0.8) *
        (0.68 + (region.consumerPower / 100) * 0.46);
    }
  }
  const average = Object.values(totals).reduce((total, value) => total + value, 0) / INDUSTRIES.length;
  return Object.fromEntries(
    Object.entries(totals).map(([industryId, value]) => [industryId, value / Math.max(1, average)]),
  );
}

function chooseIndustry(rng, countryId, stylePreferred, usedIndustries, industryCounts, industryDemand) {
  const country = COUNTRY_BY_ID[countryId];
  const candidates = INDUSTRIES.map((industry) => {
    const countryBias = country.specialties.includes(industry.id) ? 1.48 : 0.78;
    const styleBias = stylePreferred?.includes(industry.id) ? 1.45 : 1;
    const duplicatePenalty = usedIndustries.has(industry.id) ? 0.3 : 1;
    const demandWeight = industryDemand[industry.id] ?? 1;
    const coveragePenalty = 1 + (industryCounts[industry.id] ?? 0) * 0.68;
    const regionBias =
      getRegionsOfCountry(countryId).reduce((total, region) => total + region.industryBias[industry.id], 0) /
      Math.max(1, getRegionsOfCountry(countryId).length);
    return {
      industry,
      weight:
        countryBias *
        styleBias *
        duplicatePenalty *
        (0.65 + regionBias * 0.5) *
        (demandWeight ** 0.9 / coveragePenalty),
    };
  });
  const picked = pickWeighted(rng, candidates, (candidate) => candidate.weight);
  const industry = picked?.industry ?? INDUSTRIES[0];
  industryCounts[industry.id] = (industryCounts[industry.id] ?? 0) + 1;
  return industry;
}

function chooseRegionForIndustry(rng, countryId, industryId, excluded = new Set()) {
  const regions = getRegionsOfCountry(countryId);
  const candidates = regions.filter((region) => !excluded.has(region.id));
  const pool = candidates.length ? candidates : regions;
  return pickWeighted(rng, pool, (region) => {
    const specialization = region.industryBias[industryId] ?? 0.8;
    return 0.4 + specialization * 2 + region.businessClimate / 60 + region.infrastructure / 90;
  });
}

function assignAIGroupFinancials(group, country, rng, config) {
  const targetNetWorth = group.netWorthTarget;
  const companyAssetTotal = targetNetWorth * 1.18;
  const cash = targetNetWorth * rng.range(0.11, 0.19);
  const companyDebt = companyAssetTotal * 0.11;
  const groupDebt = Math.max(0, companyAssetTotal + cash - companyDebt - targetNetWorth);
  group.cash = roundTo(cash, 2);
  group.debt = roundTo(groupDebt, 2);
  group.totalCompanyAssets = companyAssetTotal;
  group.companyDebtBudget = companyDebt;
  group.assets = roundTo(companyAssetTotal + cash, 2);
  group.liabilities = roundTo(groupDebt + companyDebt, 2);
  group.equity = roundTo(group.assets - group.liabilities, 2);
  group.valuation = roundTo(targetNetWorth, 2);
  group.shares = Math.max(20_000_000, Math.round((targetNetWorth / (country ? 1 : 1)) / 2.5) * 1_000_000);
  group.sharePrice = roundTo(group.valuation / (group.shares / 1_000_000), 2);
  return { companyAssetTotal, companyDebt };
}

function createAICompanies(config, rng, groups, countries, usedCompanyNames, industryCounts, industryDemand) {
  const allCompanies = [];
  const groupMap = Object.fromEntries(groups.map((group) => [group.id, group]));
  for (const group of groups) {
    const country = COUNTRY_BY_ID[group.countryId];
    const style = GROUP_STYLES.find((item) => item.id === group.styleId) ?? GROUP_STYLES[0];
    assignAIGroupFinancials(group, country, rng, config);
    const companyCount = group.companySlot || 2;
    const usedIndustries = new Set();
    const usedRegions = new Set();
    const weights = [];
    const chosen = [];
    for (let index = 0; index < companyCount; index += 1) {
      const industry = chooseIndustry(
        rng,
        country.id,
        style.preferred,
        usedIndustries,
        industryCounts,
        industryDemand,
      );
      usedIndustries.add(industry.id);
      const region = chooseRegionForIndustry(rng, country.id, industry.id, usedRegions);
      if (region && companyCount <= 3) usedRegions.add(region.id);
      const weight = industry.capitalIntensity * rng.range(0.72, 1.28) * (style.preferred.includes(industry.id) ? 1.12 : 1);
      weights.push(weight);
      chosen.push({ industry, region });
    }
    const weightTotal = weights.reduce((total, weight) => total + weight, 0);
    for (let index = 0; index < chosen.length; index += 1) {
      const { industry, region } = chosen[index];
      const assets = (group.totalCompanyAssets * weights[index]) / weightTotal;
      const company = generateCompanyFinancials({
        rng,
        group,
        country,
        region,
        industry,
        assets,
        config,
      });
      company.id = `co-${group.countryId}-${group.id.split('-').at(-1)}-${index + 1}`;
      company.name = uniqueCompanyName(rng, group.countryId, industry.id, usedCompanyNames);
    company.productId = chooseProductForCompany(industry.id, company.regionId, company.name);
      company.foundedYear = Math.max(config.basic.startYear - 70, group.foundedYear + rng.int(0, 24));
      // AI 的初始海外足迹由贸易开放度、集团风格与 AI 海外倾向共同决定。
      const tradeEnabled = !config.rules?.extended || config.rules.extended.internationalTrade !== false;
      if (tradeEnabled) {
        const overseasChance = clamp(0.14 + style.overseas * 0.13 * config.ai.overseas, 0.08, 0.52);
        if (rng.bool(overseasChance)) {
          const targets = COUNTRIES.filter((item) => item.id !== group.countryId);
          const target = pickWeighted(rng, targets, (item) => item.tradeOpenness + style.overseas * 0.2);
          if (target) company.footprint.push(target.id);
        }
        if (rng.bool(overseasChance * 0.35)) {
          const targets = COUNTRIES.filter(
            (item) => item.id !== group.countryId && !company.footprint.includes(item.id),
          );
          const target = pickWeighted(rng, targets, (item) => item.tradeOpenness * 0.8);
          if (target) company.footprint.push(target.id);
        }
      }
      company.debt = (group.companyDebtBudget * assets) / Math.max(1, group.totalCompanyAssets);
      company.liabilities = roundTo(company.debt, 2);
      company.equity = roundTo(company.assets - company.liabilities, 2);
      allCompanies.push(company);
      group.companyIds.push(company.id);
    }
    group.totalCompanyAssets = undefined;
    group.companyDebtBudget = undefined;
    group.netWorthTarget = undefined;
  }
  return { companies: allCompanies, groupMap };
}

function createPlayerFamily(config, rng, country) {
  const size = clamp(config.basic.familySize, 1, 6);
  const familyName = config.basic.familyName || '林';
  const members = [];
  const usedGivenNames = new Set();
  for (let index = 0; index < size; index += 1) {
    let given = randomGivenName(rng, country.id);
    let attempts = 0;
    while (usedGivenNames.has(given) && attempts < 20) {
      given = randomGivenName(rng, country.id);
      attempts += 1;
    }
    if (usedGivenNames.has(given)) given = `${given}${index + 1}`;
    usedGivenNames.add(given);
    const isChairman = index === 0;
    const isSpouse = index === 1 && size > 1;
    // 子女从第三位开始；第一位子女被标为潜在继承人，但继承仍取决于
    // 年龄、能力与忠诚，而不是固定顺位。
    const isHeir = index === 2 && size > 2;
    const abilityBase = 46 + country.education * 20 + rng.range(-6, 12);
    const ability = Math.round(clamp(abilityBase + (isChairman ? 12 : 0) + rng.range(-9, 9), 25, 96));
    const skillVariation = (salt) => {
      let hash = 0;
      for (const char of `${given}${familyName}${index}${salt}`) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
      return (hash % 29) - 14;
    };
    let role = '家族成员';
    if (isChairman) role = '董事长';
    else if (isSpouse) role = '家族理事';
    else if (index === 2) role = '执行董事';
    const age = isChairman
      ? rng.int(47, 59)
      : isSpouse
        ? rng.int(43, 55)
        : rng.int(18, 34);
    members.push({
      id: `fam-${index + 1}`,
      name: `${given}·${familyName}`,
      givenName: given,
      familyName,
      age,
      role,
      relation: isChairman ? '本人' : isSpouse ? '配偶' : '子女',
      ability,
      skills: {
        finance: Math.round(clamp(ability + skillVariation('finance') + (country.financeDepth ?? 0) * 12, 15, 98)),
        management: Math.round(clamp(ability + skillVariation('management') + (isChairman ? 8 : 0), 15, 98)),
        technology: Math.round(clamp(ability + skillVariation('technology') + (country.technology ?? 0) * 15, 15, 98)),
        commerce: Math.round(clamp(ability + skillVariation('commerce') + (country.tradeOpenness ?? 0) * 10, 15, 98)),
        diplomacy: Math.round(clamp(ability + skillVariation('diplomacy') + (country.diplomacy ?? 0) * 10, 15, 98)),
      },
      training: { finance: 0, management: 0, technology: 0, commerce: 0, diplomacy: 0 },
      lastTrainedYear: null,
      loyalty: Math.round(clamp(60 + rng.range(-10, 25) + (isChairman ? 10 : 0), 35, 98)),
      ambition: Math.round(clamp(35 + rng.range(-12, 35), 10, 95)),
      isChairman,
      isHeir,
      alive: true,
      generation: 1,
      joinedYear: isChairman ? config.basic.startYear - rng.int(10, 25) : null,
    });
  }
  return members;
}

function createFamilyMembersForPlayer(config, rng, country) {
  const members = createPlayerFamily(config, rng, country);
  const chairman = members.find((member) => member.isChairman) ?? members[0];
  return { members, chairman };
}

function createPlayerGroup(
  config,
  rng,
  countries,
  usedNames,
  usedCompanyNames,
  industryCounts,
  industryDemand,
) {
  const start = START_BY_ID[config.basic.startSize] ?? START_BY_ID.medium;
  const country = COUNTRY_BY_ID[config.basic.hqCountryId];
  const difficulty = DIFFICULTY_BY_ID[config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
  const costFactor = COUNTRY_COST_FACTOR[country.id] ?? 1;
  const startCapitalFactor = costFactor * difficulty.playerCapital;
  const regions = getRegionsOfCountry(country.id);
  const seat = regions.reduce((best, region) =>
    region.businessClimate > (best?.businessClimate ?? -1) ? region : best,
  );
  const family = createFamilyMembersForPlayer(config, rng, country);
  const totalCompanyAssets = start.companyAssets * startCapitalFactor * (0.96 + start.companyScale * 0.04);
  const companyDebt = totalCompanyAssets * 0.105;
  const cash = start.cash * startCapitalFactor;
  const debt = start.debt * startCapitalFactor;
  const bookEquity = totalCompanyAssets + cash - companyDebt - debt;
  const playerCompanyCount = start.companyCount;
  const industries = [];
  const usedIndustries = new Set();
  const usedRegions = new Set();
  const companySpecs = [];
  for (let index = 0; index < playerCompanyCount; index += 1) {
    const picked = chooseIndustry(
      rng,
      country.id,
      country.specialties,
      usedIndustries,
      industryCounts,
      industryDemand,
    );
    usedIndustries.add(picked.id);
    industries.push(picked);
    const region = chooseRegionForIndustry(rng, country.id, picked.id, usedRegions);
    if (region && playerCompanyCount > 2) usedRegions.add(region.id);
    companySpecs.push({ industry: picked, region });
  }
  const companyWeights = companySpecs.map(
    (spec) => spec.industry.capitalIntensity * rng.range(0.8, 1.2),
  );
  const weightTotal = companyWeights.reduce((total, value) => total + value, 0);
  const player = {
    groupId: `grp-player`,
    chairmanId: family.chairman.id,
    familyName: config.basic.familyName,
    generation: 1,
    prestige: Math.round(clamp(38 + country.education * 20 + rng.range(-6, 10), 20, 84)),
    family: {
      members: family.members,
      history: [],
      successionCount: 0,
      heirId: family.members.find((member) => member.isHeir)?.id ?? family.members.find((member) => member.id !== family.chairman.id)?.id ?? family.chairman.id,
      successionRule: 'merit',
      assets: roundTo(Math.max(0, bookEquity) * 0.06, 2),
      lastFamilyEventTick: 0,
    },
    strategy: {
      posture: 'growth',
      riskAppetite: 0.55,
      dividendRate: 0.15,
      rndPriority: 0.5,
      expansionFocus: 'home',
      describedAs: '在稳健增长与长期资产之间寻找平衡。',
    },
    guide: {
      active: Boolean(config.basic.guideMode),
      step: 0,
    },
    objectives: [],
    actions: [],
    holdings: {
      realEstate: [],
      futures: [],
    },
    achievements: {},
    recentReports: [],
    lastBoardReviewTick: 0,
    board: {
      confidence: start.boardConfidence,
      members: 5,
      lastDividend: 0,
    },
  };
  const group = {
    id: 'grp-player',
    name: config.basic.groupName,
    countryId: country.id,
    regionId: seat.id,
    isPlayer: true,
    emblem: (config.basic.groupName.match(/[\u4e00-\u9fa5]/)?.[0] ?? '资'),
    brandSymbol: chooseBrandSymbol(country.id, 'steward', config.basic.groupName),
    brandPattern: countryBrand(country.id).pattern,
    color: '#b2883b',
    styleId: 'family',
    styleName: '家族经营',
    styleDescription: '家族控制、长期主义，以信誉与人才网络弥补规模不足。',
    philosophy: '把每一代人的耐心，变成下一代的资本。',
    preferredIndustries: country.specialties.slice(0, 3),
    riskTolerance: player.strategy.riskAppetite,
    overseasAppetite: 0.42,
    acquisitionAppetite: 0.5,
    cooperation: 0.55,
    rndAppetite: 0.45,
    expansionAppetite: 0.52,
    goal: '打造一个能够穿越世代的家族商业集团',
    ceo: `${family.chairman.givenName}·${family.chairman.familyName}`,
    foundedYear: config.basic.startYear - rng.int(3, 30),
    managementQuality: Math.round(clamp(54 + country.education * 22 + rng.range(-5, 9), 30, 92)),
    cash: roundTo(cash, 2),
    debt: roundTo(debt, 2),
    companyIds: [],
    projects: [],
    relations: {},
    metrics: {
      revenue: 0,
      profit: 0,
      margin: 0,
      employees: 0,
      influence: 0,
      markets: 0,
      companies: 0,
    },
    monthly: { revenue: 0, costs: 0, profit: 0, interest: 0, tax: 0, net: 0 },
    ttm: { revenue: 0, profit: 0 },
    valuation: roundTo(bookEquity, 2),
    bookEquity: roundTo(bookEquity, 2),
    sharePrice: 0,
    shares: 100_000_000,
    totalCompanyAssets: roundTo(totalCompanyAssets, 2),
    companyDebtBudget: roundTo(companyDebt, 2),
    lastActionTick: 0,
    status: 'active',
    history: [],
    news: [],
    isPublic: false,
  };
  usedNames.add(group.name);
  const companies = [];
  const prefix = groupShortName(group.name);
  for (let index = 0; index < companySpecs.length; index += 1) {
    const spec = companySpecs[index];
    const assets = (totalCompanyAssets * companyWeights[index]) / weightTotal;
    const company = generateCompanyFinancials({
      rng,
      group,
      country,
      region: spec.region,
      industry: spec.industry,
      assets,
      isPlayerOwned: true,
      config,
    });
    company.id = `co-player-${index + 1}`;
    company.name = uniqueCompanyName(
      rng,
      country.id,
      spec.industry.id,
      usedCompanyNames,
      index === 0 ? prefix : null,
    );
    company.productId = chooseProductForCompany(spec.industry.id, company.regionId, company.name);
    company.foundedYear = Math.max(config.basic.startYear - 55, group.foundedYear + rng.int(0, 14));
    company.debt = (companyDebt * assets) / Math.max(1, totalCompanyAssets);
    company.liabilities = roundTo(company.debt, 2);
    company.equity = roundTo(company.assets - company.liabilities, 2);
    company.cash = roundTo(company.assets * rng.range(0.045, 0.08), 2);
    companies.push(company);
    group.companyIds.push(company.id);
  }
  group.assets = roundTo(totalCompanyAssets + cash, 2);
  group.liabilities = roundTo(companyDebt + debt, 2);
  group.equity = roundTo(group.assets - group.liabilities, 2);
  group.netWorthTarget = undefined;
  group.totalCompanyAssets = undefined;
  group.companyDebtBudget = undefined;
  return { group, companies, player };
}

function allocateGroupSlots(groups, config, rng) {
  const targetCompanies = Math.max(groups.length * 2, Math.round(groups.length * rng.range(2.15, 3.1)));
  const base = Math.floor(targetCompanies / groups.length);
  let remaining = targetCompanies - base * groups.length;
  const ranked = rng.shuffle(groups);
  for (const group of groups) group.companySlot = base;
  for (let index = 0; index < remaining; index += 1) {
    ranked[index % ranked.length].companySlot += 1;
  }
  return targetCompanies;
}

function initializeInfluence(state) {
  const groups = state.world.groups;
  const companies = state.world.companies;
  for (const group of Object.values(groups)) group.metrics.influence = 0;
  for (const region of Object.values(state.world.regions)) region.influence = {};
  for (const company of Object.values(companies)) {
    const group = groups[company.groupId];
    if (!group) continue;
    const homeRegion = state.world.regions[company.regionId];
    if (!homeRegion) continue;
    const assetWeight = 9 + company.assets * 0.42 + company.brand * 0.12;
    homeRegion.influence[group.id] = (homeRegion.influence[group.id] ?? 0) + assetWeight * 3;
    const homeCountryRegions = getRegionsOfCountry(company.countryId);
    for (const region of homeCountryRegions) {
      if (region.id === company.regionId) continue;
      const points = assetWeight * 0.3;
      state.world.regions[region.id].influence[group.id] = (state.world.regions[region.id].influence[group.id] ?? 0) + points;
    }
    for (const footprintCountryId of company.footprint) {
      if (footprintCountryId === company.countryId) continue;
      const footprintRegions = getRegionsOfCountry(footprintCountryId);
      const targetDefinition = footprintRegions.reduce((best, region) =>
        region.businessClimate > (best?.businessClimate ?? -1) ? region : best,
      );
      const target = targetDefinition ? state.world.regions[targetDefinition.id] : null;
      if (target) {
        const points = assetWeight * 0.22;
        target.influence[group.id] = (target.influence[group.id] ?? 0) + points;
      }
    }
  }
  for (const region of Object.values(state.world.regions)) {
    const entries = Object.entries(region.influence);
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    if (!Number.isFinite(total) || total <= 0) {
      region.influence = {};
      continue;
    }
    for (const [groupId, value] of entries) {
      if (isNaN(value)) delete region.influence[groupId];
    }
    const numericTotal = Object.values(region.influence).reduce((sum, value) => sum + value, 0);
    region.influenceShare = Object.fromEntries(
      Object.entries(region.influence).map(([groupId, value]) => [groupId, value / Math.max(1, numericTotal)]),
    );
    for (const [groupId, share] of Object.entries(region.influenceShare)) {
      const group = groups[groupId];
      if (group) group.metrics.influence += share * (region.gdp / 1000 + 0.4);
    }
  }
}

function createInitialEvents(state, rng) {
  const country = COUNTRY_BY_ID[state.config.basic.hqCountryId];
  const largestGroups = Object.values(state.world.groups)
    .filter((group) => !group.isPlayer)
    .sort((a, b) => b.valuation - a.valuation)
    .slice(0, 4);
  const events = [];
  const push = (type, severity, headline, body, tags = []) => {
    events.push({
      id: `evt-start-${events.length + 1}`,
      tick: 0,
      year: state.clock.year,
      month: state.clock.month,
      type,
      severity,
      headline,
      body,
      tags,
      groupIds: [],
      countryIds: [],
      companyIds: [],
      read: false,
      createdAt: Date.now(),
    });
  };
  push(
    'world',
    'info',
    `${country.name}进入新的商业周期`,
    `${country.description} ${state.config.basic.groupName}选择在此扎根。市场已经开放，第一批竞争者正在行动。`,
    ['世界生成', country.name],
  );
  if (largestGroups[0]) {
    push(
      'group',
      'info',
      `${largestGroups[0].name}成为全球最受关注的集团之一`,
      `以${largestGroups[0].styleName}著称的${largestGroups[0].name}公布了新的长期投资计划，市场正在评估它的下一步。`,
      ['集团动态', largestGroups[0].styleName],
    );
  }
  if (largestGroups[1]) {
    push(
      'market',
      'positive',
      `${largestGroups[1].countryId === 'guguji' ? '能源' : largestGroups[1].countryId === 'houhu' ? '科技' : '消费'}板块出现资金流入`,
      '全球资本开始重新定价增长与风险，区域市场出现结构性机会。',
      ['市场', '资金流向'],
    );
  }
  push(
    'player',
    'info',
    `家族理事会已批准你的首份经营授权`,
    `你的家族将${state.config.basic.groupName}的未来交到你手中。董事会给出的首要任务：在扩张与现金流之间找到自己的节奏。`,
    ['家族', '开局'],
  );
  const policyRegion = rng.pick(getRegionsOfCountry(country.id));
  if (policyRegion) {
    push(
      'policy',
      'neutral',
      `${policyRegion.name}推出营商环境改革试点`,
      '审批流程与职业培训投入将逐步改善，投资者正在观察政策能否落地。',
      ['政策', policyRegion.name],
    );
  }
  return events.reverse();
}

function createObjectives(state) {
  const start = START_BY_ID[state.config.basic.startSize] ?? START_BY_ID.medium;
  const targets = {
    small: { netWorth: 80, influenceRegions: 2, markets: 3, acquisitions: 2 },
    medium: { netWorth: 320, influenceRegions: 3, markets: 5, acquisitions: 3 },
    large: { netWorth: 1200, influenceRegions: 5, markets: 7, acquisitions: 4 },
  }[state.config.basic.startSize] ?? { netWorth: 320, influenceRegions: 3, markets: 5, acquisitions: 3 };
  return [
    {
      id: 'obj-turnaround',
      title: '先止血',
      description: '让所有在营企业实现月度盈利。',
      category: '短期 · 经营',
      metric: 'lossCompanies',
      target: 0,
      direction: 'down',
      progress: 0,
      status: 'active',
      reward: '管理层信心',
    },
    {
      id: 'obj-first-acquisition',
      title: '第一次吞并',
      description: '完成第一笔外部企业收购。',
      category: '短期 · 扩张',
      metric: 'acquisitions',
      target: 1,
      progress: 0,
      status: 'active',
      reward: '并购经验',
    },
    {
      id: 'obj-first-overseas',
      title: '离开母国',
      description: '让业务进入至少 2 个国家市场。',
      category: '短期 · 海外',
      metric: 'marketCountries',
      target: 2,
      progress: 0,
      status: 'active',
      reward: '海外渠道',
    },
    {
      id: 'obj-region-share',
      title: '让一个区域记住你',
      description: '在 2 个区域取得 8% 以上的商业影响力。',
      category: '短期 · 区域',
      metric: 'shareRegions',
      target: 2,
      progress: 0,
      status: 'active',
      reward: '区域政策席位',
    },
    {
      id: 'obj-profit-growth',
      title: '利润要往上走',
      description: '让集团月度利润较三个月前增长 10%。',
      category: '短期 · 财务',
      metric: 'profitGrowth',
      target: 0.1,
      progress: 0,
      status: 'active',
      reward: '董事会信心 +3',
    },
    {
      id: 'obj-networth',
      title: '资本的里程碑',
      description: `将集团净值提升至 ${targets.netWorth}M¤。`,
      category: '中期 · 规模',
      metric: 'netWorth',
      target: targets.netWorth,
      progress: 0,
      status: 'active',
      reward: '董事会信心 +5',
    },
    {
      id: 'obj-industry-leader',
      title: '行业龙头',
      description: '成为至少一个产业的全球估值第一集团。',
      category: '中期 · 行业',
      metric: 'industryLeader',
      target: 1,
      progress: 0,
      status: 'active',
      reward: '行业定价权',
    },
    {
      id: 'obj-influence',
      title: '区域话事人',
      description: `在 ${targets.influenceRegions} 个区域成为影响力第一的商业集团。`,
      category: '中期 · 区域',
      metric: 'influencedRegions',
      target: targets.influenceRegions,
      progress: 0,
      status: 'active',
      reward: '政策情报与优先准入',
    },
    {
      id: 'obj-markets',
      title: '跨越国境',
      description: `让集团业务进入 ${targets.markets} 个国家市场。`,
      category: '中期 · 海外',
      metric: 'marketCountries',
      target: targets.markets,
      progress: 0,
      status: 'active',
      reward: '海外品牌声誉',
    },
    {
      id: 'obj-acquisitions',
      title: '吞并与整合',
      description: `完成 ${targets.acquisitions} 次企业收购。`,
      category: '中期 · 并购',
      metric: 'acquisitions',
      target: targets.acquisitions,
      progress: 0,
      status: 'active',
      reward: '集团估值溢价',
    },
    {
      id: 'obj-assets-100b',
      title: '百亿资产',
      description: '集团总资产达到 10,000M¤（100 亿金元）。',
      category: '长期 · 规模',
      metric: 'assets',
      target: 10000,
      progress: 0,
      status: 'active',
      reward: '全球资本俱乐部席位',
    },
    {
      id: 'obj-seven-countries',
      title: '七国商业版图',
      description: '在七个国家都拥有活跃业务。',
      category: '长期 · 全球化',
      metric: 'marketCountries',
      target: 7,
      progress: 0,
      status: 'active',
      reward: '全球商业帝国',
    },
    {
      id: 'obj-tech-master',
      title: '技术制高点',
      description: '集团旗下最高技术能力达到 85。',
      category: '长期 · 科技',
      metric: 'techScore',
      target: 85,
      progress: 0,
      status: 'active',
      reward: '技术护城河',
    },
    {
      id: 'obj-legacy',
      title: '家族的第一章',
      description: `带领集团经营 ${Math.max(5, Math.round(state.config.basic.durationYears / 2))} 年，并建立一份可传承的资产。`,
      category: '长期 · 家族',
      metric: 'yearsSurvived',
      target: Math.max(5, Math.round(state.config.basic.durationYears / 2)),
      progress: 0,
      status: 'active',
      reward: '家族声望',
    },
  ];
}

/**
 * 创建完整初始存档。
 * @param {object} partialConfig 新世界设置向导提交的配置
 * @returns {object} state
 */
export function generateWorld(partialConfig) {
  const isCompleteConfig = Boolean(
    partialConfig?.basic &&
      partialConfig?.ai &&
      partialConfig?.rules &&
      partialConfig?.eventRates &&
      partialConfig?.meta,
  );
  const config = isCompleteConfig
    ? structuredClone(partialConfig)
    : createDefaultConfig(partialConfig);
  if (!isCompleteConfig) {
    if (partialConfig?.basic) Object.assign(config.basic, partialConfig.basic);
    if (partialConfig?.ai) Object.assign(config.ai, partialConfig.ai);
    if (partialConfig?.eventRates) Object.assign(config.eventRates, partialConfig.eventRates);
  }
  config.rules = resolveRules(partialConfig?.rules ?? config.rules);
  config.ai.groupsPerCountry = clamp(Math.round(config.ai.groupsPerCountry), 3, 5);
  config.basic.familySize = clamp(Math.round(config.basic.familySize), 1, 6);
  config.basic.durationYears = clamp(Math.round(config.basic.durationYears), 10, 100);
  config.basic.startYear = clamp(Math.round(config.basic.startYear), 1980, 2060);
  config.basic.guideMode = Boolean(config.basic.guideMode);
  config.basic.minimalMode = Boolean(config.basic.minimalMode);
  config.basic.tradingMode = Boolean(config.basic.tradingMode);

  const worldRng = new RNG(config.basic.seed, 'world-generation');
  const regions = initRegions(config, worldRng);
  const countries = initCountries(config, worldRng, regions);
  const aiGroups = createAIGroups(config, worldRng, countries);
  const usedNames = new Set(aiGroups.map((group) => group.name));
  const usedCompanyNames = new Set();
  const industryCounts = Object.fromEntries(INDUSTRIES.map((industry) => [industry.id, 0]));
  const industryDemand = computeIndustryDemandWeights();
  allocateGroupSlots(aiGroups, config, worldRng);
  const generatedAI = createAICompanies(
    config,
    worldRng,
    aiGroups,
    countries,
    usedCompanyNames,
    industryCounts,
    industryDemand,
  );
  const playerBundle = createPlayerGroup(
    config,
    worldRng,
    countries,
    usedNames,
    usedCompanyNames,
    industryCounts,
    industryDemand,
  );
  const allGroups = [...aiGroups, playerBundle.group];
  const groups = Object.fromEntries(allGroups.map((group) => [group.id, group]));
  const companies = {
    ...Object.fromEntries(generatedAI.companies.map((company) => [company.id, company])),
    ...Object.fromEntries(playerBundle.companies.map((company) => [company.id, company])),
  };
  const player = playerBundle.player;
  for (const otherGroup of allGroups) {
    if (otherGroup.isPlayer) continue;
    otherGroup.relations['grp-player'] = 0;
    groups['grp-player'].relations[otherGroup.id] = 0;
  }
  const clock = createClock(config.basic.startYear, config.basic.durationYears, {
    speed: 0,
    paused: true,
  });

  const state = {
    schemaVersion: SCHEMA_VERSION,
    gameId: `ce-${config.basic.seed}-${config.basic.startYear}`,
    createdAt: new Date().toISOString(),
    config,
    clock,
    player,
    world: {
      seed: config.basic.seed,
      generationMode: config.basic.generationMode,
      difficulty: config.basic.difficulty,
      countries,
      regions,
      groups,
      companies,
      markets: {},
      events: [],
      news: [],
      indices: {
        groupNetWorth: [],
        market: [],
        inflation: [],
        commodities: {},
      },
      macro: {
        sentiment: 50,
        cycle: 'expansion',
        creditStress: 0.16,
        commodityIndex: 100,
        globalGrowth: 0.021,
      },
      stats: {
        acquisitions: 0,
        bankruptcies: 0,
        newCompanies: 0,
        projectsCompleted: 0,
        mergers: 0,
      },
      eventState: {
        cooldowns: {},
        activeEffects: [],
        lastCrisisYear: null,
      },
      effects: [],
      pendingToasts: [],
      alliances: [],
      usedCompanyNames: [...usedCompanyNames],
      dailyLog: [],
    },
    meta: {
      saveLabel: config.basic.gameName,
      lastSavedAt: null,
      lastPlayedAt: null,
      rngState: new RNG(config.basic.seed, 'simulation').snapshot(),
      version: SCHEMA_VERSION,
    },
  };

  initializeInfluence(state);
  state.world.events = createInitialEvents(state, worldRng);
  state.world.news = state.world.events.slice(0, 4);
  player.objectives = createObjectives(state);
  state.meta.rngState = new RNG(config.basic.seed, 'simulation').snapshot();
  initializePhaseTwo(state);
  ensureHaoliyou(state);
  seedIntroDecision(state);
  primeEconomy(state, { rng: new RNG(config.basic.seed, 'initial-market') });
  // 开局生成阶段的新闻已进入事件流，不应在玩家刚进入时作为实时弹窗。
  state.world.pendingToasts = [];

  return state;
}

export { initializeInfluence, createObjectives };
