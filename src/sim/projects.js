/**
 * 投资项目与新企业生命周期。
 * ------------------------------------------------------------------
 * 玩家与 AI 共用同一套项目队列：
 * - new-company      新建子公司
 * - market-expansion 进入新的国家市场
 * - capacity        扩建产能
 * 新建与扩建付款在项目启动时完成，项目完成时才把资产并入经营体系。
 * 这样投资会有建设期，也更符合重资产商业的节奏。
 */
import { COMPANY_NOUNS, COMPANY_PREFIXES, GIVEN_NAMES, GROUP_NAME_PARTS } from '../data/names.js';
import { COUNTRY_BY_ID } from '../data/countries.js';
import { getRegionsOfCountry } from '../data/regions.js';
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { DIFFICULTY_BY_ID } from '../data/settings.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import { RNG } from '../core/rng.js';
import { addRegionalInfluence } from './influence.js';
import { pushEvent } from './events.js';
import { initializeCompanyInstitutions } from './institutions.js';
import { chooseProductForCompany } from '../data/products.js';
import { transferMinorityStake } from './equity.js';

export const PROJECT_TYPES = Object.freeze({
  newCompany: 'new-company',
  marketExpansion: 'market-expansion',
  capacity: 'capacity',
});

function nextId(state, prefix) {
  state.world.projectCounter = (state.world.projectCounter ?? 0) + 1;
  return `${prefix}-${state.world.projectCounter}`;
}

/** 使用稳定候选池生成可用公司名。 */
export function makeUniqueCompanyName(state, countryId, industryId, preferredPrefix = null) {
  const prefixes = COMPANY_PREFIXES[countryId] ?? COMPANY_PREFIXES.tangyuan;
  const nouns = COMPANY_NOUNS[industryId] ?? ['实业'];
  const used = new Set(state.world.usedCompanyNames ?? []);
  const candidates = [];
  if (preferredPrefix) candidates.push(`${preferredPrefix}${nouns[0]}`);
  for (const prefix of prefixes) {
    for (const noun of nouns) candidates.push(`${prefix}${noun}`);
  }
  for (const candidate of candidates) {
    if (!used.has(candidate)) {
      used.add(candidate);
      state.world.usedCompanyNames = [...used];
      return candidate;
    }
  }
  let index = 2;
  while (used.has(`${prefixes[0]}${nouns[0]} ${index}`)) index += 1;
  const fallback = `${prefixes[0]}${nouns[0]} ${index}`;
  used.add(fallback);
  state.world.usedCompanyNames = [...used];
  return fallback;
}

export function isCompanyNameAvailable(state, name) {
  if (!name || String(name).trim().length < 2) return false;
  const normalized = String(name).trim();
  return !(state.world.usedCompanyNames ?? []).includes(normalized);
}

function nextCompanyId(state) {
  state.world.companyCounter = (state.world.companyCounter ?? 0) + 1;
  let id = `co-${state.world.companyCounter + 100}`;
  while (state.world.companies[id]) {
    state.world.companyCounter += 1;
    id = `co-${state.world.companyCounter + 100}`;
  }
  return id;
}

export function estimateNewCompanyBaseCost(state, { countryId, regionId, industryId, scale = 1 }) {
  const region = state.world.regions[regionId];
  const industry = INDUSTRY_BY_ID[industryId];
  const country = COUNTRY_BY_ID[countryId];
  if (!region || !industry || !country) return null;
  const difficultyProfile =
    DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
  const costPressure = difficultyProfile.costPressure ?? 1;
  const base =
    2.1 +
    industry.capitalIntensity * 1.65 +
    (region.wageLevel / 100) * 1.6 +
    (region.landCost / 100) * 1.1 +
    (region.corruption / 100) * 1.2 -
    (region.businessClimate / 100) * 0.8;
  const scaleFactor = { small: 0.82, standard: 1.25, flagship: 1.95 }[scale] ?? 1.25;
  return roundTo(Math.max(2.4, base * scaleFactor * costPressure), 1);
}

export function estimateNewCompanyProjection(state, { countryId, regionId, industryId, investment }) {
  const region = state.world.regions[regionId];
  const industry = INDUSTRY_BY_ID[industryId];
  if (!region || !industry) return null;
  const assets = investment * 0.86;
  const capacity = assets * 0.24;
  const priceIndex = state.world.markets?.[`${countryId}:${industryId}`]?.priceIndex ?? 100;
  const expectedRevenue = capacity * (priceIndex / 100) * 0.82;
  const variable = capacity * 0.82 * 0.62;
  const fixed = capacity * 0.11;
  const expectedProfit = expectedRevenue - variable - fixed - expectedRevenue * 0.05;
  return {
    assets: roundTo(assets, 1),
    capacity: roundTo(capacity, 2),
    expectedMonthlyRevenue: roundTo(expectedRevenue, 2),
    expectedMonthlyProfit: roundTo(expectedProfit, 2),
    expectedMargin: expectedRevenue > 0 ? expectedProfit / expectedRevenue : 0,
  };
}

function createSubsidiary(state, group, project) {
  const country = COUNTRY_BY_ID[project.countryId];
  const region = state.world.regions[project.regionId];
  const industry = INDUSTRY_BY_ID[project.industryId];
  if (!country || !region || !industry) return null;
  const rng = new RNG(`${state.config.basic.seed}:project:${project.id}:${project.completedTick ?? state.clock.tick}`);
  const assets = project.investment * 0.86;
  const capacity = assets * 0.24 * (0.96 + rng.next() * 0.08);
  const skill = region.skill ?? 60;
  const corruption = region.corruption ?? 30;
  const id = nextCompanyId(state);
  const name =
    project.name ??
    makeUniqueCompanyName(
      state,
      project.countryId,
      project.industryId,
      group.isPlayer ? group.name.replace(/集团|控股|资本|实业/g, '').slice(0, 2) : null,
    );
  const ceoPool = GIVEN_NAMES[project.countryId] ?? GIVEN_NAMES.tangyuan;
  const company = {
    id,
    name,
    groupId: group.id,
    countryId: project.countryId,
    regionId: project.regionId,
    industryId: project.industryId,
    foundedYear: state.clock.year,
    status: 'active',
    isPlayerOwned: group.isPlayer,
    listed: false,
    assets: roundTo(assets, 2),
    liabilities: 0,
    equity: roundTo(assets, 2),
    cash: roundTo(Math.max(1.2, assets * 0.12), 2),
    valuation: roundTo(assets * 0.88, 2),
    capacity: roundTo(capacity, 2),
    nominalCapacity: roundTo(capacity, 2),
    productId: chooseProductForCompany(project.industryId, project.regionId, name),
    quality: Math.round(clamp(40 + skill * 0.28 + industry.capitalIntensity * 5 + (rng.next() * 10 - 2), 20, 90)),
    brand: Math.round(clamp(32 + (group.metrics?.influence ?? 0) * 0.3 + rng.next() * 12, 15, 82)),
    technology: Math.round(clamp(38 + region.technology * 0.25 + industry.rdIntensity * 60 + rng.next() * 9, 18, 92)),
    efficiency: roundTo(0.44 + skill / 300 + (100 - corruption) / 1500, 3),
    unitCostRate: roundTo(
      clamp(
        0.67 - (skill - 45) / 700 + (region.wageLevel - 55) / 900 + (corruption - 30) / 1800,
        0.48,
        0.78,
      ),
      4,
    ),
    fixedCostRate: roundTo(0.06 + industry.capitalIntensity * 0.025, 4),
    marketingRate: roundTo(industry.marketingIntensity * 0.9, 4),
    rndRate: roundTo(industry.rdIntensity * 0.8, 4),
    employees: Math.max(18, Math.round(capacity * 22)),
    footprint: [project.countryId],
    utilization: 0,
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
    ttm: { revenue: 0, profit: 0, months: 0, annualizedRevenue: 0, annualizedProfit: 0 },
    lastMonth: null,
    distressMonths: 0,
    riskScore: 0.2,
    personality: '新建子公司，正在建立本地团队与客户关系。',
    ceo: `${rng.pick(ceoPool)}·${(GROUP_NAME_PARTS[project.countryId]?.roots ?? ['远见'])[0]}`,
    history: [],
    news: [],
    upgradeLevel: 0,
    newlyFounded: true,
    foundedTick: state.clock.tick,
    segment: project.segment ?? null,
  };
  initializeCompanyInstitutions(state, company);
  state.world.companies[id] = company;
  group.companyIds.push(id);
  if (project.coInvestorGroupId && project.coInvestorShare > 0) {
    const partner = state.world.groups[project.coInvestorGroupId];
    if (partner) {
      transferMinorityStake(
        state,
        company,
        group.id,
        partner.id,
        project.coInvestorShare,
        project.investment * project.coInvestorShare,
      );
    }
  }
  state.world.stats.newCompanies = (state.world.stats.newCompanies ?? 0) + 1;
  const topRegion = getRegionsOfCountry(project.countryId).reduce((best, candidate) =>
    candidate.businessClimate > (best?.businessClimate ?? -1) ? candidate : best,
  );
  if (topRegion) {
    addRegionalInfluence(state, group.id, topRegion.id, project.investment * 5.5);
  }
  pushEvent(state, {
    type: company.isPlayerOwned ? 'player' : 'group',
    severity: 'positive',
    headline: `${group.name}的${company.name}正式投入运营`,
    body: `${company.name}在${COUNTRY_BY_ID[project.countryId]?.name ?? ''}${region.name}落成，初始资产 ${formatMoney(company.assets)}，主营${industry.name}。建设与设备投资已经转化为可运营产能。`,
    tags: ['新企业', industry.shortName, region.name],
    groupIds: [group.id],
    companyIds: [company.id],
    countryIds: [project.countryId],
    industryIds: [project.industryId],
  });
  return company;
}

export function startNewCompanyProject(state, group, payload, durationMonths = 3) {
  const project = {
    id: nextId(state, 'proj'),
    type: PROJECT_TYPES.newCompany,
    groupId: group.id,
    countryId: payload.countryId,
    regionId: payload.regionId,
    industryId: payload.industryId,
    segment: payload.segment ?? null,
    investment: payload.investment,
    name: payload.name ?? null,
    coInvestorGroupId: payload.coInvestorGroupId ?? null,
    coInvestorShare: payload.coInvestorShare ?? 0,
    startedTick: state.clock.tick,
    completeTick: state.clock.tick + durationMonths * 30,
    status: 'building',
  };
  group.projects = group.projects ?? [];
  group.projects.push(project);
  state.world.stats.projectsStarted = (state.world.stats.projectsStarted ?? 0) + 1;
  return project;
}

export function startMarketExpansionProject(state, group, { companyId, countryId, cost }, durationMonths = 2) {
  const company = state.world.companies[companyId];
  const country = COUNTRY_BY_ID[countryId];
  if (!company || !country) return null;
  const project = {
    id: nextId(state, 'proj'),
    type: PROJECT_TYPES.marketExpansion,
    groupId: group.id,
    companyId,
    countryId,
    investment: cost,
    startedTick: state.clock.tick,
    completeTick: state.clock.tick + durationMonths * 30,
    status: 'building',
  };
  group.projects = group.projects ?? [];
  group.projects.push(project);
  return project;
}

export function startCapacityProject(state, group, { companyId, investment }, durationMonths = 2) {
  const company = state.world.companies[companyId];
  if (!company) return null;
  const project = {
    id: nextId(state, 'proj'),
    type: PROJECT_TYPES.capacity,
    groupId: group.id,
    companyId,
    investment,
    startedTick: state.clock.tick,
    completeTick: state.clock.tick + durationMonths * 30,
    status: 'building',
  };
  group.projects = group.projects ?? [];
  group.projects.push(project);
  return project;
}

/**
 * 每月推进项目。返回完成项目摘要供 UI 提示。
 */
export function advanceProjects(state) {
  const completed = [];
  for (const group of Object.values(state.world.groups)) {
    if (!group.projects?.length) continue;
    const remaining = [];
    for (const project of group.projects) {
      if (project.completeTick > state.clock.tick) {
        remaining.push(project);
        continue;
      }
      project.completedTick = state.clock.tick;
      state.world.stats.projectsCompleted = (state.world.stats.projectsCompleted ?? 0) + 1;
      if (project.type === PROJECT_TYPES.newCompany) {
        const company = createSubsidiary(state, group, project);
        if (company) completed.push({ project, company });
      } else if (project.type === PROJECT_TYPES.marketExpansion) {
        const company = state.world.companies[project.companyId];
        if (company && company.status === 'active' && !company.footprint.includes(project.countryId)) {
          company.footprint.push(project.countryId);
          const targetRegion = getRegionsOfCountry(project.countryId)
            .map((region) => state.world.regions[region.id])
            .filter(Boolean)
            .sort((a, b) => b.businessClimate - a.businessClimate)[0];
          if (targetRegion) addRegionalInfluence(state, group.id, targetRegion.id, project.investment * 6);
          pushEvent(state, {
            type: group.isPlayer ? 'player' : 'group',
            severity: 'positive',
            headline: `${company.name}进入${COUNTRY_BY_ID[project.countryId]?.name ?? ''}市场`,
            body: `销售网络与本地合作已经建立。${company.name}现在可以在${COUNTRY_BY_ID[project.countryId]?.name ?? ''}开展业务，并享受更低的跨境摩擦。`,
            tags: ['市场扩张', INDUSTRY_BY_ID[company.industryId]?.shortName ?? '市场'],
            groupIds: [group.id],
            companyIds: [company.id],
            countryIds: [project.countryId],
            industryIds: [company.industryId],
          });
          completed.push({ project, company });
        }
      } else if (project.type === PROJECT_TYPES.capacity) {
        const company = state.world.companies[project.companyId];
        if (company && company.status === 'active') {
          const addedAssets = project.investment * 0.84;
          company.assets = roundTo(company.assets + addedAssets, 2);
          company.equity = roundTo(company.equity + addedAssets, 2);
          company.capacity = roundTo(company.capacity + addedAssets * 0.24, 2);
          company.nominalCapacity = company.capacity;
          company.quality = roundTo(clamp(company.quality + 0.6, 0, 99), 1);
          pushEvent(state, {
            type: group.isPlayer ? 'player' : 'group',
            severity: 'positive',
            headline: `${company.name}完成产能扩建`,
            body: `新增 ${formatMoney(project.investment)} 资本开支转化为产能，单位固定成本有望摊薄。`,
            tags: ['产能', INDUSTRY_BY_ID[company.industryId]?.shortName ?? '经营'],
            groupIds: [group.id],
            companyIds: [company.id],
            countryIds: [company.countryId],
          });
          completed.push({ project, company });
        }
      }
    }
    group.projects = remaining;
  }
  return completed;
}

export function projectMonthsRemaining(state, project) {
  return Math.max(0, Math.ceil((project.completeTick - state.clock.tick) / 30));
}

export function activeProjectsOfGroup(group) {
  return group?.projects ?? [];
}
