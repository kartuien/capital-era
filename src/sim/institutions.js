/**
 * 第二阶段制度状态初始化与兼容迁移。
 * ------------------------------------------------------------------
 * 设计原则：
 * - 不覆盖第一阶段已有字段；
 * - 所有新增字段均可重复调用 ensure* 补齐；
 * - 旧存档加载时通过 migratePhaseTwo() 获得新结构；
 * - 新企业、新集团创建时调用相同的初始化函数，避免两套数据契约。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { getRegionsOfCountry } from '../data/regions.js';
import {
  INDUSTRY_CHAINS,
  CONSUMER_ARCHETYPES,
  COUNTRY_INSTITUTIONS,
  LABOR_CONFIG,
  TRADE_CONFIG,
  MANAGEMENT_CONFIG,
} from '../data/economy.js';
import {
  COMPANY_AUTOMATION_TEMPLATES,
  DEFAULT_GROUP_POLICY,
  DEFAULT_GROUP_RULES,
  cloneDefaultPreferences,
  cloneDefaultGroupPolicy,
  cloneDefaultRules,
} from '../data/automation.js';
import { chooseProductForCompany } from '../data/products.js';
import { clamp, roundTo } from '../core/format.js';
import { hashString } from '../core/rng.js';
import { ensureBonds } from './bonds.js';

export const PHASE_TWO_SCHEMA_VERSION = 2;

function defaultInstitution(countryId) {
  return COUNTRY_INSTITUTIONS[countryId] ?? COUNTRY_INSTITUTIONS.tangyuan;
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function chooseSegment(companyId, industryId) {
  const chain = INDUSTRY_CHAINS[industryId];
  if (!chain?.segments?.length) return null;
  const index = hashString(`${companyId}:${industryId}:segment`) % chain.segments.length;
  return chain.segments[index].id;
}

function computeRegionIncome(region) {
  const perCapita = region.gdp / Math.max(0.1, region.population);
  return clamp(18 + perCapita * 1.35 + (region.consumerPower - 50) * 0.2, 12, 98);
}

function computePortScore(region) {
  if (region.type === 'port') return 1.35;
  if (region.type === 'coastal') return 1.05;
  if (region.type === 'financial') return 0.66;
  if (region.type === 'industrial') return 0.42;
  if (region.type === 'tech') return 0.26;
  if (region.type === 'agriculture') return 0.2;
  if (region.type === 'resource') return 0.3;
  return 0.18;
}

export function initializeRegionInstitutions(state) {
  for (const region of Object.values(state.world.regions)) {
    const archetype = CONSUMER_ARCHETYPES[region.type] ?? CONSUMER_ARCHETYPES.urban;
    const income = computeRegionIncome(region);
    const affluentShare = clamp(0.045 + income / 560, 0.04, 0.26);
    const middleShare = clamp(0.2 + income / 330, 0.24, 0.48);
    const massShare = clamp(1 - affluentShare - middleShare, 0.28, 0.7);
    region.consumer = region.consumer ?? {
      archetype: region.type,
      incomeIndex: roundTo(income, 2),
      savingsRate: archetype.savingsRate,
      priceSensitivity: archetype.priceSensitivity,
      brandAffinity: archetype.brandAffinity,
      qualityPreference: archetype.qualityPreference,
      localBias: archetype.localBias,
      segments: {
        mass: roundTo(massShare, 3),
        middle: roundTo(middleShare, 3),
        affluent: roundTo(affluentShare, 3),
      },
      budget: roundTo(region.gdp * 1000 * 0.46, 2),
      lastUpdatedTick: 0,
    };

    const laborForce = Math.max(0.01, region.laborForce);
    const unemployment = clamp(region.unemployment, 1, 30);
    const employed = laborForce * (1 - unemployment / 100);
    region.labor = region.labor ?? {
      participation: LABOR_CONFIG.participationBase,
      laborSupply: roundTo(laborForce, 4),
      employed: roundTo(employed, 4),
      employees: roundTo(employed, 4),
      companyEmployees: 0,
      unemployed: roundTo(laborForce - employed, 4),
      vacancies: 0,
      skillPool: roundTo(region.skill * (0.55 + region.training / 200), 2),
      talentPool: roundTo(laborForce * (0.012 + region.training / 4300), 4),
      averageWage: roundTo(0.018 + (region.wageLevel / 100) * 0.115, 4),
      recruitmentCost: roundTo(0.0004 + (region.wageLevel / 100) * 0.0018, 5),
      trainingCost: roundTo(0.16 + region.training / 260, 3),
      wageGrowth: 0,
      shortage: 0,
      lastUpdatedTick: 0,
    };

    region.trade = region.trade ?? {
      portScore: computePortScore(region),
      portCapacity: 0,
      exports: 0,
      imports: 0,
      throughput: 0,
      lastUpdatedTick: 0,
    };
    region.marketStats = region.marketStats ?? {
      salesValue: 0,
      companyCount: 0,
      employment: 0,
      investment: 0,
      shareByGroup: {},
      shareByIndustry: {},
      lastUpdatedTick: 0,
    };
    region.automationInfluence = region.automationInfluence ?? 0;
  }
}

export function initializeCountryInstitutions(state) {
  for (const countryDefinition of COUNTRIES) {
    const country = state.world.countries[countryDefinition.id];
    if (!country) continue;
    const institution = defaultInstitution(countryDefinition.id);
    if ((country.stability ?? 0) <= 1) {
      // 第一阶段旧存档把 0–1 的静态稳定度直接写入了动态状态。
      country.stability = roundTo((country.stability ?? countryDefinition.stability) * 100, 1);
    }
    country.consumptionTax = country.consumptionTax ?? institution.consumptionTax;
    country.propertyTax = country.propertyTax ?? institution.propertyTax;
    country.exportTariff = country.exportTariff ?? institution.exportTariff;
    country.depositRate = country.depositRate ?? institution.depositRate;
    country.reserveRatio = country.reserveRatio ?? institution.reserveRatio;
    country.bankLiquidity = country.bankLiquidity ?? institution.bankLiquidity;
    country.lendingSpread = country.lendingSpread ?? institution.lendingSpread;
    country.fiscalSpendingRatio = country.fiscalSpendingRatio ?? institution.fiscalSpendingRatio;
    country.fiscalCapacity = country.fiscalCapacity ?? institution.fiscalCapacity;

    country.fiscal = country.fiscal ?? {
      revenue: { corporate: 0, consumption: 0, tariff: 0, property: 0, total: 0 },
      spending: 0,
      balance: 0,
      debt: roundTo(country.gdp * 1000 * 0.28, 2),
      taxBurden: 0,
      lastUpdatedTick: 0,
    };
    country.banking = country.banking ?? {
      deposits: 0,
      corporateLoans: 0,
      consumerLoans: roundTo(country.gdp * 1000 * 0.12, 2),
      reserves: 0,
      creditSupply: 0,
      depositRate: country.depositRate,
      lendingRate: country.policyRate + country.lendingSpread,
      nplRatio: 0.024,
      lastUpdatedTick: 0,
    };
    country.trade = country.trade ?? {
      exports: 0,
      imports: 0,
      balance: 0,
      portCapacity: 0,
      portUtilization: 0,
      byIndustry: {},
      partners: {},
      lastUpdatedTick: 0,
    };
    country.labor = country.labor ?? {
      laborSupply: 0,
      employed: 0,
      unemployed: 0,
      vacancies: 0,
      averageWage: 0,
      wageGrowth: 0,
      shortage: 0,
      lastUpdatedTick: 0,
    };
    country.history = ensureArray(country.history);
  }
}

export function refreshCountryPortCapacity(state) {
  for (const countryDefinition of COUNTRIES) {
    const country = state.world.countries[countryDefinition.id];
    if (!country) continue;
    const regions = getRegionsOfCountry(countryDefinition.id)
      .map((region) => state.world.regions[region.id])
      .filter(Boolean);
    const portScore = regions.reduce((total, region) => total + (region.trade?.portScore ?? computePortScore(region)), 0);
    const capacity =
      Math.max(1, country.gdp) *
      TRADE_CONFIG.portCapacityFactor *
      (0.52 + portScore * 0.36) *
      (0.7 + country.tradeOpenness * 0.45);
    country.trade.portCapacity = roundTo(capacity, 2);
    for (const region of regions) {
      region.trade = region.trade ?? { portScore: computePortScore(region) };
      const regionCapacity = capacity * ((region.trade?.portScore ?? computePortScore(region)) / Math.max(0.2, portScore));
      region.trade.portCapacity = roundTo(regionCapacity, 2);
    }
  }
}

export function refreshCountryLaborAggregates(state) {
  for (const countryDefinition of COUNTRIES) {
    const country = state.world.countries[countryDefinition.id];
    if (!country) continue;
    const regions = getRegionsOfCountry(countryDefinition.id)
      .map((region) => state.world.regions[region.id])
      .filter(Boolean);
    const supply = regions.reduce((total, region) => total + (region.labor?.laborSupply ?? 0), 0);
    const employed = regions.reduce((total, region) => total + (region.labor?.employed ?? 0), 0);
    const unemployed = regions.reduce((total, region) => total + (region.labor?.unemployed ?? 0), 0);
    const vacancies = regions.reduce((total, region) => total + (region.labor?.vacancies ?? 0), 0);
    const averageWage = regions.reduce((total, region) => total + (region.labor?.averageWage ?? 0), 0) / Math.max(1, regions.length);
    country.labor.laborSupply = roundTo(supply, 4);
    country.labor.employed = roundTo(employed, 4);
    country.labor.unemployed = roundTo(unemployed, 4);
    country.labor.vacancies = roundTo(vacancies, 4);
    country.labor.averageWage = roundTo(averageWage, 4);
    country.labor.shortage = roundTo(vacancies / Math.max(0.01, unemployed + vacancies), 4);
  }
}

export function initializeCompanyInstitutions(state, company) {
  if (!company) return company;
  const region = state.world.regions[company.regionId];
  const country = state.world.countries[company.countryId];
  const industry = INDUSTRY_BY_ID[company.industryId];
  const chain = INDUSTRY_CHAINS[company.industryId];
  if (!region || !country || !industry) return company;
  company.groupId = company.groupId ?? company.controllingGroupId;
  company.controllingGroupId = company.controllingGroupId ?? company.groupId;
  company.segment = company.segment ?? chooseSegment(company.id || company.name, company.industryId);
  company.ownership = company.ownership ?? {};
  if (!Object.keys(company.ownership).length && company.groupId) {
    company.ownership[company.groupId] = {
      shares: 1,
      economic: 1,
      voting: 1,
      acquiredTick: 0,
    };
  }
  company.freeFloat = company.freeFloat ?? 0;
  company.pricePosition = company.pricePosition ?? 1;
  company.pricingMode = company.pricingMode ?? 'match';
  company.priceHistory = company.priceHistory ?? [];

  const requiredEmployees =
    company.workforce?.requiredEmployees ??
    Math.max(6, Math.round((company.nominalCapacity ?? company.capacity) * (industry.capitalIntensity > 1 ? 18 : 24) * (1.35 - region.skill / 150)));
  company.workforce = company.workforce ?? {
    employees: company.employees ?? requiredEmployees,
    requiredEmployees,
    skill: roundTo(region.skill, 2),
    morale: 64,
    turnover: LABOR_CONFIG.annualTurnover,
    trainingBudgetRate: 0.008,
    recruitmentCost: 0,
    trainingCost: 0,
    wageBill: 0,
    vacancies: Math.max(0, requiredEmployees - (company.employees ?? requiredEmployees)),
    lastUpdatedTick: 0,
  };
  if (company.workforce.employees == null) company.workforce.employees = company.employees ?? requiredEmployees;
  if (company.workforce.requiredEmployees == null) company.workforce.requiredEmployees = requiredEmployees;
  if (company.employees == null) company.employees = company.workforce.employees;
  company.staffingRatio =
    company.staffingRatio ??
    roundTo(clamp(company.workforce.employees / Math.max(1, requiredEmployees), 0.25, 1.2), 4);
  company.production = company.production ?? {
    equipmentQuality: roundTo(clamp(0.78 + (company.efficiency ?? 0.6) * 0.18, 0.55, 0.98), 3),
    maintenanceRate: 0.012,
    effectiveCapacity: roundTo((company.capacity ?? 1) * clamp(company.staffingRatio ?? 1, 0.35, 1.12), 2),
    lastUpdatedTick: 0,
  };
  company.inventory = company.inventory ?? {
    units: roundTo((company.capacity ?? 1) * 0.06, 3),
    value: roundTo((company.capacity ?? 1) * 0.06 * (company.unitCostRate ?? 0.6), 2),
    targetMonths: company.automationPreferences?.inventoryMonths ?? 1.2,
    turnover: 6,
    lastUpdatedTick: 0,
  };
  company.costBase = company.costBase ?? {
    inputIndex: 1,
    wageLevel: region.wageLevel,
    priceLevel: country.priceLevel,
    totalIndex: 1,
    lastUpdatedTick: 0,
  };
  company.inputCostIndex = company.inputCostIndex ?? 1;
  company.costIndex = company.costIndex ?? 1;
  company.effectiveUnitCostRate =
    company.effectiveUnitCostRate ?? roundTo((company.unitCostRate ?? 0.6) * company.costIndex, 5);
  company.credit = company.credit ?? {
    rating: 'BBB',
    score: 0.6,
    spread: 0.03,
    lastReviewTick: 0,
  };
  company.manager = company.manager ?? null;
  company.managerCandidates = ensureArray(company.managerCandidates);
  company.contracts = ensureArray(company.contracts);
  company.automationPreferences = {
    ...cloneDefaultPreferences(),
    ...(company.automationPreferences ?? {}),
  };
  company.productId = company.productId ?? chooseProductForCompany(company.industryId, company.regionId, company.name);
  company.rndBaseRate = company.rndBaseRate ?? company.rndRate ?? 0.03;
  company.marketingBaseRate = company.marketingBaseRate ?? company.marketingRate ?? 0.03;
  company.supplySources = ensureArray(company.supplySources);
  company.riskNotes = ensureArray(company.riskNotes);
  company.monthly = company.monthly ?? {};
  company.monthly.consumptionTax = company.monthly.consumptionTax ?? 0;
  company.monthly.propertyTax = company.monthly.propertyTax ?? 0;
  company.monthly.workforceCost = company.monthly.workforceCost ?? 0;
  company.monthly.contractIncome = company.monthly.contractIncome ?? 0;
  company.monthly.contractCost = company.monthly.contractCost ?? 0;
  company.monthly.minorityProfit = company.monthly.minorityProfit ?? 0;
  company.segmentMeta = chain?.segments?.find((segment) => segment.id === company.segment) ?? chain?.segments?.[0] ?? null;
  return company;
}

export function initializeGroupInstitutions(state, group) {
  if (!group) return group;
  group.equityHoldings = group.equityHoldings ?? {};
  group.management = group.management ?? {
    quality: group.managementQuality ?? 60,
    systemsLevel: 0,
    regionalHQs: [],
    executives: [],
    span: 0,
    capacity: 0,
    utilization: 0,
    overhead: 0,
    coordinationPenalty: 0,
    lastUpdatedTick: 0,
  };
  group.management.regionalHQs = ensureArray(group.management.regionalHQs);
  group.management.executives = ensureArray(group.management.executives);
  group.credit = group.credit ?? {
    rating: 'BBB',
    score: 0.6,
    spread: 0.03,
    lastReviewTick: 0,
  };
  group.memory = group.memory ?? {
    playerAggression: 0,
    lastAggressionTick: -99999,
    sellRestraint: 0,
    defensiveCashTarget: 0.08,
    allianceSeeking: 0,
    notes: [],
  };
  group.memory.notes = ensureArray(group.memory.notes);
  group.minorityInterest = group.minorityInterest ?? 0;
  group.legacyDebt = group.legacyDebt ?? group.debt ?? 0;
  group.projects = ensureArray(group.projects);
  group.history = ensureArray(group.history);
  group.news = ensureArray(group.news);
  group.companyIds = ensureArray(group.companyIds);
  if (!group.isPlayer) {
    group.strategy = group.strategy ?? {
      focusIndustry: group.preferredIndustries?.[0] ?? 'technology',
      focusCountry: group.countryId,
      posture: 'expand',
      horizonYears: 5,
      targetValuation: Math.round((group.valuation ?? 100) * 1.8),
      thesis: '用核心产业与海外市场换取长期规模',
      updatedTick: 0,
    };
    group.strategyUpdatedTick = group.strategyUpdatedTick ?? 0;
  }
  return group;
}

export function initializePlayerInstitutions(state) {
  if (!state.player) return;
  state.player.guide = state.player.guide ?? {
    active: Boolean(state.config?.basic?.guideMode),
    step: 0,
  };
  state.player.holdings = state.player.holdings ?? { realEstate: [], futures: [], equity: [], bonds: [] };
  state.player.holdings.equity = ensureArray(state.player.holdings.equity);
  state.player.holdings.bonds = ensureArray(state.player.holdings.bonds);
  state.player.holdings.realEstate = ensureArray(state.player.holdings.realEstate);
  state.player.holdings.futures = ensureArray(state.player.holdings.futures);
  state.player.board = state.player.board ?? { confidence: 62, members: 5, lastDividend: 0 };
  state.player.board.directors = ensureArray(state.player.board.directors);
  state.player.board.motions = ensureArray(state.player.board.motions);
  state.player.board.mode = state.player.board.mode ?? 'advisor';
  state.player.board.lastMotionTick = state.player.board.lastMotionTick ?? 0;
  state.player.automation = state.player.automation ?? {
    version: 1,
    group: {
      level: 0,
      policy: cloneDefaultGroupPolicy(),
      rules: cloneDefaultRules(),
    },
    regional: {},
    subgroups: [],
    companies: {},
    templates: COMPANY_AUTOMATION_TEMPLATES.map((template) => structuredClone(template)),
    customTemplates: [],
    inbox: [],
    executionLog: [],
    lastRunTick: 0,
  };
  const automation = state.player.automation;
  automation.group = automation.group ?? { level: 0, policy: cloneDefaultGroupPolicy(), rules: cloneDefaultRules() };
  automation.group.policy = { ...cloneDefaultGroupPolicy(), ...(automation.group.policy ?? {}) };
  automation.group.rules = ensureArray(automation.group.rules).length
    ? automation.group.rules
    : cloneDefaultRules();
  automation.regional = automation.regional ?? {};
  automation.subgroups = ensureArray(automation.subgroups);
  automation.companies = automation.companies ?? {};
  automation.templates = ensureArray(automation.templates);
  if (!automation.templates.length) {
    automation.templates = COMPANY_AUTOMATION_TEMPLATES.map((template) => structuredClone(template));
  }
  automation.customTemplates = ensureArray(automation.customTemplates);
  automation.inbox = ensureArray(automation.inbox);
  automation.executionLog = ensureArray(automation.executionLog);
  const playerGroup = state.world.groups[state.player.groupId];
  for (const companyId of playerGroup?.companyIds ?? []) {
    const company = state.world.companies[companyId];
    if (!company) continue;
    automation.companies[companyId] = automation.companies[companyId] ?? {
      levelOverride: null,
      useGroupRules: true,
      templateId: 'steady',
      preferences: { ...cloneDefaultPreferences(), ...(company.automationPreferences ?? {}) },
      rules: [],
      lastRunTick: 0,
    };
  }
}

export function initializeWorldInstitutions(state) {
  state.world.loans = ensureArray(state.world.loans);
  state.world.agreements = ensureArray(state.world.agreements);
  state.world.creditMarket = state.world.creditMarket ?? {
    lastUpdatedTick: 0,
    totalDeposits: 0,
    totalLoans: 0,
    averageLendingRate: 0.06,
    liquidity: 1,
  };
  state.world.trade = state.world.trade ?? {
    flows: [],
    byCountry: {},
    lastUpdatedTick: 0,
  };
  state.world.trade.flows = ensureArray(state.world.trade.flows);
  state.world.trade.partners = state.world.trade.partners ?? {};
  state.world.supplyChain = state.world.supplyChain ?? {
    lastOutput: {},
    intermediateDemand: {},
    industryInputCost: {},
    lastUpdatedTick: 0,
  };
  state.world.fiscal = state.world.fiscal ?? {
    totalRevenue: 0,
    totalSpending: 0,
    balance: 0,
    lastUpdatedTick: 0,
  };
  state.world.automation = state.world.automation ?? {
    lastRunTick: 0,
    recommendationsCreated: 0,
    actionsExecuted: 0,
    actionsBlocked: 0,
  };
  state.world.stats = state.world.stats ?? {};
  state.world.stats.automationActions = state.world.stats.automationActions ?? 0;
  state.world.stats.boardMotions = state.world.stats.boardMotions ?? 0;
  state.world.stats.defaults = state.world.stats.defaults ?? 0;
  state.world.stats.loansIssued = state.world.stats.loansIssued ?? 0;
  state.world.stats.tradeContracts = state.world.stats.tradeContracts ?? 0;
  state.world.stats.managersHired = state.world.stats.managersHired ?? 0;
  state.world.decisionEvents = ensureArray(state.world.decisionEvents);
  state.world.decisionLog = ensureArray(state.world.decisionLog);
  state.world.decisionCooldowns = state.world.decisionCooldowns ?? {};
  state.world.decisionSequence = state.world.decisionSequence ?? 0;
  state.world.haoliyou = state.world.haoliyou ?? null;
}

export function initializePhaseTwo(state) {
  if (!state?.world) return state;
  state.schemaVersion = PHASE_TWO_SCHEMA_VERSION;
  state.meta = state.meta ?? {};
  state.meta.version = PHASE_TWO_SCHEMA_VERSION;
  initializeWorldInstitutions(state);
  initializeCountryInstitutions(state);
  initializeRegionInstitutions(state);
  for (const company of Object.values(state.world.companies ?? {})) {
    initializeCompanyInstitutions(state, company);
  }
  for (const group of Object.values(state.world.groups ?? {})) {
    initializeGroupInstitutions(state, group);
  }
  initializePlayerInstitutions(state);
  ensureBonds(state);
  refreshCountryPortCapacity(state);
  refreshCountryLaborAggregates(state);
  return state;
}

/** 兼容旧存档。旧世界没有新增字段时只补结构，不改写历史财务数值。 */
export function migratePhaseTwo(state) {
  if (!state?.world) throw new Error('存档结构无效：缺少 world。');
  if (state.schemaVersion > PHASE_TWO_SCHEMA_VERSION) {
    throw new Error(`存档版本 ${state.schemaVersion} 高于当前支持的 ${PHASE_TWO_SCHEMA_VERSION}。`);
  }
  return initializePhaseTwo(state);
}
