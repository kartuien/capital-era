/**
 * 只读选择器：把原始状态整理成 UI 需要的视图模型。
 * 视图层不得直接修改状态；所有写操作走 sim/actions.js。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../data/industries.js';
import { REGION_BY_ID, getRegionsOfCountry } from '../data/regions.js';
import { START_BY_ID, ruleEnabled } from '../data/settings.js';
import { clamp, roundTo, sum } from '../core/format.js';
import { regionInfluenceRanking } from './influence.js';
import { projectMonthsRemaining } from './projects.js';
import { countPlayerInfluencedRegions, playerMarketCountryCount } from './finance.js';
import { familySummary } from './family.js';

export function getPlayerGroup(state) {
  return state.world.groups[state.player?.groupId] ?? null;
}

export function getPlayerCompanies(state, includeInactive = false) {
  const group = getPlayerGroup(state);
  if (!group) return [];
  return group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company && (includeInactive || company.status === 'active'));
}

export function activeCompanies(state) {
  return Object.values(state.world.companies).filter((company) => company.status === 'active');
}

export function companyValueLabel(company) {
  if (!company) return '—';
  if (company.status === 'bankrupt') return '已清算';
  if (company.status === 'merged') return '已合并';
  return company.valuation;
}

export function sortedGroups(state, { includePlayer = true } = {}) {
  return Object.values(state.world.groups)
    .filter((group) => group.status === 'active' && (includePlayer || !group.isPlayer))
    .sort((a, b) => b.valuation - a.valuation);
}

export function groupRank(state, groupId) {
  const index = sortedGroups(state).findIndex((group) => group.id === groupId);
  return index >= 0 ? index + 1 : null;
}

export function groupRankChange(state) {
  const group = getPlayerGroup(state);
  if (!group?.history?.length) return 0;
  // 只在玩家集团的历史快照里看自身估值变化；排名变化由世界排序另算。
  return group.stockChange ?? 0;
}

export function marketIndexSeries(state) {
  return (state.world.indices.market ?? []).map((point) => ({
    x: point.tick,
    y: point.value,
    label: `${point.year}.${String(point.month).padStart(2, '0')}`,
  }));
}

export function playerNetWorthSeries(state) {
  return (state.world.indices.netWorth ?? []).map((point) => ({
    x: point.tick,
    y: point.player,
    label: `${point.year}.${String(point.month).padStart(2, '0')}`,
  }));
}

export function playerSnapshot(state) {
  const group = getPlayerGroup(state);
  if (!group) return null;
  const companies = getPlayerCompanies(state);
  const countries = new Set();
  for (const company of companies) {
    for (const countryId of company.footprint ?? [company.countryId]) countries.add(countryId);
  }
  const start = START_BY_ID[state.config.basic.startSize] ?? START_BY_ID.medium;
  const marketSeries = marketIndexSeries(state);
  const indexValue = marketSeries.at(-1)?.y ?? 1000;
  const indexPrevious = marketSeries.length > 1 ? marketSeries.at(-2).y : indexValue;
  const indexChange = indexPrevious > 0 ? indexValue / indexPrevious - 1 : 0;
  const objectives = state.player.objectives ?? [];
  const companyCash = companies.reduce((total, company) => total + Math.max(0, company.cash ?? 0), 0);
  return {
    group,
    companies,
    start,
    rank: groupRank(state, group.id),
    rankChange: 0,
    cash: group.cash,
    companyCash,
    totalCash: group.cash + companyCash,
    debt: group.debt,
    assets: group.assets,
    liabilities: group.liabilities,
    netWorth: group.valuation,
    equity: group.equity,
    revenue: group.monthly?.revenue ?? 0,
    annualizedRevenue: group.ttm?.revenue ?? (group.monthly?.revenue ?? 0) * 12,
    profit: group.monthly?.profit ?? 0,
    annualizedProfit: group.ttm?.profit ?? (group.monthly?.profit ?? 0) * 12,
    margin: group.monthly?.margin ?? 0,
    debtRatio: group.debt > 0 ? group.debt / Math.max(1, group.valuation) : 0,
    leverage: group.liabilities / Math.max(1, group.assets),
    employees: group.metrics?.employees ?? 0,
    companyCount: companies.length,
    marketCountries: countries.size,
    influence: group.metrics?.influence ?? 0,
    regionsTop5: group.metrics?.regionsTop5 ?? 0,
    regionsPresent: group.metrics?.regionsPresent ?? 0,
    influencedRegions: countPlayerInfluencedRegions(state),
    marketCountryCount: playerMarketCountryCount(state),
    boardConfidence: state.player.board?.confidence ?? 62,
    stockChange: group.stockChange ?? 0,
    shares: group.shares,
    sharePrice: group.sharePrice,
    indexChange,
    indexValue,
    objectivesCompleted: objectives.filter((item) => item.status === 'completed').length,
    objectivesTotal: objectives.length,
    family: familySummary(state),
    activeProjects: group.projects?.length ?? 0,
    properties: state.player.holdings?.realEstate?.length ?? 0,
    acquisitionCount: state.world.stats?.playerAcquisitions ?? 0,
    history: group.history ?? [],
  };
}

export function globalSnapshot(state) {
  const markets = Object.values(state.world.markets ?? {});
  const demand = sum(markets, (market) => market.demand);
  const supply = sum(markets, (market) => market.supply);
  const sold = sum(markets, (market) => market.soldValue);
  const avgPrice = markets.length > 0 ? sum(markets, (market) => market.priceIndex) / markets.length : 100;
  const groups = sortedGroups(state);
  const active = activeCompanies(state);
  const series = marketIndexSeries(state);
  const indexValue = series.at(-1)?.y ?? 1000;
  const previous = series.length > 1 ? series.at(-2).y : indexValue;
  return {
    groups,
    companies: active,
    groupCount: groups.length,
    companyCount: active.length,
    demand,
    supply,
    sold,
    sellThrough: demand > 0 ? Math.min(1, sold / Math.max(1, demand)) : 0,
    utilization: supply > 0 ? sold / supply : 0,
    avgPrice,
    indexValue,
    indexChange: previous > 0 ? indexValue / previous - 1 : 0,
    cycle: state.world.macro.cycle,
    sentiment: state.world.macro.sentiment,
    creditStress: state.world.macro.creditStress,
    openGaps: markets
      .filter((market) => market.shortfall > 0)
      .sort((a, b) => b.shortfall - a.shortfall),
    oversupply: markets.filter((market) => market.supply > market.demand * 1.18).length,
    pendingEvents: state.world.pendingToasts?.length ?? 0,
  };
}

export function countryAggregateInfluence(state, countryId) {
  const regions = getRegionsOfCountry(countryId)
    .map((region) => state.world.regions[region.id])
    .filter(Boolean);
  const totals = {};
  for (const region of regions) {
    for (const [groupId, share] of Object.entries(region.influenceShare ?? {})) {
      totals[groupId] = (totals[groupId] ?? 0) + share * (0.4 + region.gdp / 1200);
    }
  }
  const total = Object.values(totals).reduce((totalValue, value) => totalValue + value, 0);
  if (total <= 0) return [];
  return Object.entries(totals)
    .map(([groupId, value]) => ({
      group: state.world.groups[groupId],
      share: value / total,
    }))
    .filter((item) => item.group)
    .sort((a, b) => b.share - a.share);
}

export function countrySummary(state, countryId) {
  const definition = COUNTRY_BY_ID[countryId];
  const macro = state.world.countries[countryId];
  if (!definition || !macro) return null;
  const regions = getRegionsOfCountry(countryId)
    .map((region) => state.world.regions[region.id])
    .filter(Boolean);
  const gdp = sum(regions, (region) => region.gdp);
  const population = sum(regions, (region) => region.population);
  const influence = countryAggregateInfluence(state, countryId);
  const playerId = state.player?.groupId;
  const playerInfluence = influence.find((item) => item.group?.id === playerId)?.share ?? 0;
  const playerCompanies = getPlayerCompanies(state).filter(
    (company) => company.countryId === countryId || company.footprint?.includes(countryId),
  );
  const marketValues = {};
  for (const industry of INDUSTRIES) {
    const market = state.world.markets[`${countryId}:${industry.id}`];
    if (!market) continue;
    marketValues[industry.id] = market;
  }
  const industries = Object.entries(marketValues)
    .map(([industryId, market]) => ({
      industry: INDUSTRY_BY_ID[industryId],
      market,
      gap: market.supply > 0 ? market.demand / market.supply : 2,
    }))
    .sort((a, b) => b.gap - a.gap);
  const opportunities = industries
    .filter((item) => item.gap > 0.85)
    .slice(0, 3)
    .map((item) => ({
      ...item,
      region: regions
        .slice()
        .sort(
          (a, b) =>
            (b.industryBias[item.industry.id] ?? 0) - (a.industryBias[item.industry.id] ?? 0),
        )[0],
    }));
  const history = macro.history ?? [];
  const gdpChange =
    history.length > 1 ? macro.gdp / Math.max(0.1, history[0].gdp) - 1 : 0;
  return {
    definition,
    macro,
    regions,
    gdp,
    population,
    influence,
    playerInfluence,
    playerRank: influence.findIndex((item) => item.group?.id === playerId) + 1 || null,
    playerCompanies,
    industries,
    opportunities,
    avgBusinessClimate: sum(regions, (region) => region.businessClimate) / Math.max(1, regions.length),
    avgInfrastructure: sum(regions, (region) => region.infrastructure) / Math.max(1, regions.length),
    unemployment: sum(regions, (region) => region.unemployment) / Math.max(1, regions.length),
    gdpChange,
    tax: {
      corporate: macro.taxRate,
      consumption: macro.consumptionTax,
      tariff: macro.tariffRate,
      property: macro.propertyTax,
    },
    banking: macro.banking,
    fiscal: macro.fiscal,
    trade: macro.trade,
    labor: macro.labor,
  };
}

export function allCountrySummaries(state) {
  return COUNTRIES.map((country) => countrySummary(state, country.id)).filter(Boolean);
}

export function regionSummary(state, regionId) {
  const stateRegion = state.world.regions[regionId];
  const definition = REGION_BY_ID[regionId];
  if (!stateRegion || !definition) return null;
  const industryOpportunities = INDUSTRIES.map((industry) => {
    const market = state.world.markets[`${stateRegion.countryId}:${industry.id}`];
    return {
      industry,
      market,
      bias: stateRegion.industryBias[industry.id] ?? 0.8,
      gap: market && market.supply > 0 ? market.demand / market.supply : 2,
      price: market?.priceIndex ?? 100,
    };
  }).sort((a, b) => b.gap * b.bias - a.gap * a.bias);
  const influence = regionInfluenceRanking(state, regionId, 6).map((item) => ({
    ...item,
    isPlayer: item.group.isPlayer,
  }));
  const playerRank = influence.find((item) => item.isPlayer)?.rank ?? null;
  const playerShare = influence.find((item) => item.isPlayer)?.share ?? 0;
  const companies = activeCompanies(state).filter(
    (company) => company.regionId === regionId || company.footprint?.includes(stateRegion.countryId),
  );
  return {
    definition,
    state: stateRegion,
    influence,
    playerRank,
    playerShare,
    companies,
    localCompanies: companies.filter((company) => company.regionId === regionId).length,
    opportunities: industryOpportunities.slice(0, 4),
    consumer: stateRegion.consumer,
    labor: stateRegion.labor,
    marketStats: stateRegion.marketStats,
    industryShare: stateRegion.marketStats?.industryShare ?? {},
    development: stateRegion.development ?? {},
    playerInvestment: {
      infrastructure: stateRegion.development?.infrastructureInvestment ?? 0,
      training: stateRegion.development?.trainingInvestment ?? 0,
      sanitation: stateRegion.development?.healthInvestment ?? 0,
    },
  };
}

export function allRegionSummaries(state, countryId = null) {
  const regions = countryId ? getRegionsOfCountry(countryId) : Object.values(state.world.regions).map((r) => REGION_BY_ID[r.id]);
  return regions.map((region) => regionSummary(state, region.id)).filter(Boolean);
}

export function industryMarkets(state, industryId) {
  return COUNTRIES.map((country) => {
    const market = state.world.markets[`${country.id}:${industryId}`];
    if (!market) return null;
    const playerShare = market.shareByGroup?.[state.player?.groupId] ?? 0;
    const leaderId = market.leaderGroupId;
    return {
      country,
      market,
      playerShare,
      leader: leaderId ? state.world.groups[leaderId] : null,
      gap: market.supply > 0 ? market.demand / market.supply : 2,
    };
  }).filter(Boolean);
}

export function industrySummary(state, industryId) {
  const definition = INDUSTRY_BY_ID[industryId];
  if (!definition) return null;
  const markets = industryMarkets(state, industryId);
  const demand = sum(markets, (item) => item.market.demand);
  const supply = sum(markets, (item) => item.market.supply);
  const sold = sum(markets, (item) => item.market.soldValue);
  const avgPrice = markets.length ? sum(markets, (item) => item.market.priceIndex) / markets.length : 100;
  const avgChange = markets.length ? sum(markets, (item) => item.market.priceChange) / markets.length : 0;
  const shareTotals = {};
  for (const item of markets) {
    for (const [groupId, share] of Object.entries(item.market.shareByGroup ?? {})) {
      shareTotals[groupId] = (shareTotals[groupId] ?? 0) + share * item.market.soldValue;
    }
  }
  const shareTotal = Object.values(shareTotals).reduce((total, value) => total + value, 0);
  const players = getPlayerCompanies(state).filter((company) => company.industryId === industryId);
  const playerRevenue = sum(players, (company) => company.monthly?.revenue ?? 0);
  const industryRevenue = sum(activeCompanies(state).filter((company) => company.industryId === industryId), (company) => company.monthly?.revenue ?? 0);
  return {
    definition,
    markets,
    demand,
    supply,
    sold,
    avgPrice,
    avgChange,
    sellThrough: supply > 0 ? Math.min(1, demand / supply) : 0,
    priceChange: avgChange,
    playerShare: industryRevenue > 0 ? playerRevenue / industryRevenue : 0,
    playerRevenue,
    players,
    topGroups: Object.entries(shareTotals)
      .map(([groupId, value]) => ({
        group: state.world.groups[groupId],
        share: shareTotal > 0 ? value / shareTotal : 0,
      }))
      .filter((item) => item.group)
      .sort((a, b) => b.share - a.share)
      .slice(0, 4),
    gap: supply > 0 ? demand / supply : 2,
  };
}

export function allIndustrySummaries(state) {
  return INDUSTRIES.map((industry) => industrySummary(state, industry.id));
}

export function opportunityList(state, limit = 8) {
  const opportunities = [];
  for (const country of COUNTRIES) {
    for (const industry of INDUSTRIES) {
      const market = state.world.markets[`${country.id}:${industry.id}`];
      if (!market) continue;
      const gap = market.supply > 0 ? market.demand / market.supply : 2;
      const playerMarket = getPlayerCompanies(state).some(
        (company) => company.industryId === industry.id && company.footprint?.includes(country.id),
      );
      const score =
        Math.max(0, gap - 0.75) * 7 +
        country.tradeOpenness * 0.6 +
        (playerMarket ? 0.3 : 1) +
        (market.priceIndex < 100 ? 0.5 : 0);
      const region = getRegionsOfCountry(country.id)
        .map((item) => state.world.regions[item.id])
        .filter(Boolean)
        .sort(
          (a, b) =>
            (b.industryBias[industry.id] ?? 0) * b.businessClimate -
            (a.industryBias[industry.id] ?? 0) * a.businessClimate,
        )[0];
      opportunities.push({
        country: COUNTRY_BY_ID[country.id],
        industry,
        market,
        region,
        gap,
        score,
        priceIndex: market.priceIndex,
        playerPresent: playerMarket,
        estimatedUnitMargin: 0,
      });
    }
  }
  return opportunities.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function companyRows(state, { scope = 'mine', industryId = null, countryId = null, sort = 'valuation' } = {}) {
  let companies;
  if (scope === 'mine') companies = getPlayerCompanies(state);
  else if (scope === 'for-sale') {
    companies = activeCompanies(state).filter((company) => company.forSale && !company.isPlayerOwned);
  } else companies = activeCompanies(state);
  if (industryId) companies = companies.filter((company) => company.industryId === industryId);
  if (countryId) {
    companies = companies.filter(
      (company) => company.countryId === countryId || company.footprint?.includes(countryId),
    );
  }
  companies = companies.slice().sort((a, b) => {
    if (sort === 'revenue') return (b.monthly?.revenue ?? 0) - (a.monthly?.revenue ?? 0);
    if (sort === 'profit') return (b.monthly?.profit ?? 0) - (a.monthly?.profit ?? 0);
    if (sort === 'risk') return (b.riskScore ?? 0) - (a.riskScore ?? 0);
    return (b.valuation ?? 0) - (a.valuation ?? 0);
  });
  return companies.map((company) => ({
    company,
    group: state.world.groups[company.groupId],
    country: COUNTRY_BY_ID[company.countryId],
    region: REGION_BY_ID[company.regionId],
    industry: INDUSTRY_BY_ID[company.industryId],
  }));
}

export function projectsView(state) {
  const group = getPlayerGroup(state);
  return (group?.projects ?? []).map((project) => ({
    ...project,
    monthsRemaining: projectMonthsRemaining(state, project),
    industry: INDUSTRY_BY_ID[project.industryId],
    country: COUNTRY_BY_ID[project.countryId],
    region: project.regionId ? REGION_BY_ID[project.regionId] : null,
    company: project.companyId ? state.world.companies[project.companyId] : null,
  }));
}

export function groupRelations(state) {
  const group = getPlayerGroup(state);
  if (!group) return [];
  return Object.entries(group.relations ?? {})
    .map(([groupId, value]) => ({
      group: state.world.groups[groupId],
      value,
      allied: state.world.alliances.some(
        (alliance) =>
          (alliance.a === group.id && alliance.b === groupId) ||
          (alliance.b === group.id && alliance.a === groupId),
      ),
    }))
    .filter((item) => item.group)
    .sort((a, b) => b.value - a.value);
}

export function eventsView(state, filter = 'all', limit = 60) {
  let events = state.world.events ?? [];
  if (filter !== 'all') {
    if (filter === 'player') events = events.filter((event) => ['player', 'family', 'board'].includes(event.type));
    else if (filter === 'market') events = events.filter((event) => ['market', 'tech', 'trade'].includes(event.type));
    else if (filter === 'warning') events = events.filter((event) => ['negative', 'warning'].includes(event.severity));
    else events = events.filter((event) => event.type === filter);
  }
  return events.slice(0, limit).map((event) => ({
    ...event,
    groups: event.groupIds.map((id) => state.world.groups[id]).filter(Boolean),
    companies: event.companyIds.map((id) => state.world.companies[id]).filter(Boolean),
    countries: event.countryIds.map((id) => COUNTRY_BY_ID[id]).filter(Boolean),
  }));
}

export function newsTicker(state, limit = 5) {
  return (state.world.news ?? []).slice(0, limit);
}

export function globalRanking(state, limit = 10) {
  const groups = sortedGroups(state);
  return groups.slice(0, limit).map((group, index) => ({
    group,
    rank: index + 1,
    companyCount: group.companyIds.length,
    countries: group.operatingCountries?.length ?? group.metrics?.markets ?? 0,
    revenue: group.monthly?.revenue ?? 0,
    profit: group.monthly?.profit ?? 0,
    influence: group.metrics?.influence ?? 0,
    change: group.stockChange ?? 0,
  }));
}

export function playerRankingNeighborhood(state, radius = 2) {
  const ranked = sortedGroups(state);
  const index = ranked.findIndex((group) => group.isPlayer);
  if (index < 0) return [];
  return ranked.slice(Math.max(0, index - radius), index + radius + 1).map((group, offset) => ({
    group,
    rank: Math.max(0, index - radius) + offset + 1,
    change: group.stockChange ?? 0,
  }));
}

export function strategyOptions() {
  return [
    { id: 'growth', name: '增长优先', desc: '更积极的扩张与并购，容忍较低短期利润。' },
    { id: 'balanced', name: '均衡经营', desc: '在增长、利润与资产负债表之间保持平衡。' },
    { id: 'profit', name: '利润优先', desc: '提高分红与现金储备，降低投资节奏。' },
    { id: 'innovation', name: '创新驱动', desc: '增加研发与品牌投入，追求长期估值溢价。' },
  ];
}

export function enabledRulesSummary(state) {
  const rules = state.config.rules;
  return {
    core: Object.values(rules.core ?? {}).filter(Boolean).length,
    extended: Object.values(rules.extended ?? {}).filter(Boolean).length,
    advanced: Object.values(rules.advanced ?? {}).filter(Boolean).length,
  };
}

export function playerProperties(state) {
  if (!ruleEnabled(state, 'realEstate')) return [];
  return (state.player.holdings?.realEstate ?? []).map((holding) => ({
    ...holding,
    region: REGION_BY_ID[holding.regionId],
  }));
}

export function boardStatus(state) {
  const confidence = state.player.board?.confidence ?? 62;
  if (confidence >= 72) return { label: '坚定支持', tone: 'positive' };
  if (confidence >= 52) return { label: '稳健观察', tone: 'neutral' };
  if (confidence >= 32) return { label: '存在分歧', tone: 'warning' };
  return { label: '高度不信任', tone: 'negative' };
}

export function currentObjectiveList(state) {
  return (state.player.objectives ?? []).map((objective) => ({
    ...objective,
    percent:
      objective.status === 'completed'
        ? 1
        : objective.direction === 'down'
          ? clamp(1 - objective.progress / Math.max(1, objective.target + 1), 0, 1)
          : objective.target > 0
            ? clamp(objective.progress / objective.target, 0, 1)
            : 0,
  }));
}

export function companyCountsByIndustry(state) {
  const counts = Object.fromEntries(INDUSTRIES.map((industry) => [industry.id, 0]));
  for (const company of activeCompanies(state)) {
    counts[company.industryId] = (counts[company.industryId] ?? 0) + 1;
  }
  return counts;
}

export function recentCompanyNews(state, companyId, limit = 4) {
  return (state.world.companies[companyId]?.news ?? []).slice(0, limit);
}
