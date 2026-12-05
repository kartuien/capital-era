/**
 * 区域商业影响力。
 * ------------------------------------------------------------------
 * 影响力不是股权、企业数量或军事控制，而是企业在当地销售、就业、资产、
 * 品牌、供应链联系与公共投资形成的综合谈判力。每月按区域分摊企业销售额
 * 与员工，计算集团/行业份额，再归一化为区域影响力。
 */
import { getRegionsOfCountry } from '../data/regions.js';
import { INDUSTRY_CHAINS } from '../data/economy.js';
import { clamp, roundTo } from '../core/format.js';

const DECAY = 0.945;

function activeCompaniesOfGroup(state, groupId) {
  const group = state.world.groups[groupId];
  if (!group) return [];
  return group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company?.status === 'active');
}

function stateRegionsOfCountry(state, countryId) {
  return getRegionsOfCountry(countryId)
    .map((region) => state.world.regions[region.id])
    .filter(Boolean);
}

function allocationTargets(state, company) {
  const homeRegions = stateRegionsOfCountry(state, company.countryId);
  const home = state.world.regions[company.regionId];
  if (!home) return [];
  const others = homeRegions.filter((region) => region.id !== home.id);
  const foreignIds = (company.footprint ?? []).filter((countryId) => countryId !== company.countryId);
  const targets = [{ region: home, weight: 0.52, kind: 'home' }];
  if (others.length) {
    const gdpTotal = others.reduce((total, region) => total + Math.max(0.1, region.gdp), 0);
    for (const region of others) {
      targets.push({
        region,
        weight: 0.3 * (Math.max(0.1, region.gdp) / Math.max(0.1, gdpTotal)),
        kind: 'domestic',
      });
    }
  }
  if (foreignIds.length) {
    const foreignWeight = 0.18 / foreignIds.length;
    for (const countryId of foreignIds) {
      const regions = stateRegionsOfCountry(state, countryId);
      if (!regions.length) continue;
      const target = regions.reduce((best, region) =>
        (region.businessClimate ?? 0) > (best?.businessClimate ?? -1) ? region : best,
      );
      targets.push({ region: target, weight: foreignWeight, kind: 'foreign' });
    }
  }
  const total = targets.reduce((sum, item) => sum + item.weight, 0) || 1;
  return targets.map((item) => ({ ...item, weight: item.weight / total }));
}

function resetRegionMarketStats(state) {
  for (const region of Object.values(state.world.regions)) {
    region.marketStats = {
      salesValue: 0,
      companyCount: 0,
      employment: 0,
      assets: 0,
      groupSales: {},
      industrySales: {},
      industryGroupSales: {},
      groupShare: {},
      industryShare: {},
      lastUpdatedTick: state.clock.tick,
    };
  }
}

function accumulateRegionStats(state, company, groupId) {
  const revenue = Math.max(0, company.monthly?.revenue ?? 0);
  const employees = Math.max(0, company.workforce?.employees ?? company.employees ?? 0);
  const assets = Math.max(0, company.assets ?? 0);
  for (const target of allocationTargets(state, company)) {
    const region = target.region;
    const stats = region.marketStats;
    const localRevenue = revenue * target.weight;
    const localEmployees = employees * target.weight;
    const localAssets = assets * target.weight;
    stats.salesValue = roundTo(stats.salesValue + localRevenue, 3);
    stats.employment = roundTo(stats.employment + localEmployees, 3);
    stats.assets = roundTo(stats.assets + localAssets, 3);
    stats.companyCount += localRevenue > 0.02 ? 1 : 0;
    stats.groupSales[groupId] = roundTo((stats.groupSales[groupId] ?? 0) + localRevenue, 3);
    stats.industrySales[company.industryId] = roundTo(
      (stats.industrySales[company.industryId] ?? 0) + localRevenue,
      3,
    );
    stats.industryGroupSales[company.industryId] = stats.industryGroupSales[company.industryId] ?? {};
    stats.industryGroupSales[company.industryId][groupId] = roundTo(
      (stats.industryGroupSales[company.industryId][groupId] ?? 0) + localRevenue,
      3,
    );
    const chain = INDUSTRY_CHAINS[company.industryId];
    const linkage = chain?.inputs?.reduce((sum, input) => sum + input.coefficient, 0) ?? 0.1;
    const influencePoints =
      localRevenue * 0.34 +
      localEmployees * 0.012 +
      localAssets * 0.0035 +
      (company.brand ?? 40) * 0.07 * target.weight +
      (company.quality ?? 40) * 0.03 * target.weight +
      localRevenue * linkage * 0.06;
    region.influence = region.influence ?? {};
    region.influence[groupId] = (region.influence[groupId] ?? 0) + influencePoints;
  }
}

function normalizeRegionStats(state) {
  for (const region of Object.values(state.world.regions)) {
    const stats = region.marketStats;
    const totalSales = stats.salesValue;
    const groupEntries = Object.entries(stats.groupSales);
    stats.groupShare = Object.fromEntries(
      groupEntries.map(([groupId, value]) => [groupId, totalSales > 0 ? value / totalSales : 0]),
    );
    stats.industryShare = {};
    for (const [industryId, industrySales] of Object.entries(stats.industrySales)) {
      const groupSales = stats.industryGroupSales[industryId] ?? {};
      const total = Object.values(groupSales).reduce((sum, value) => sum + value, 0);
      stats.industryShare[industryId] = Object.fromEntries(
        Object.entries(groupSales).map(([groupId, value]) => [groupId, total > 0 ? value / total : 0]),
      );
    }
    const entries = Object.entries(region.influence ?? {}).filter(([, points]) => Number.isFinite(points) && points > 0.0001);
    const totalPoints = entries.reduce((sum, [, points]) => sum + points, 0);
    if (totalPoints <= 0) {
      region.influence = {};
      region.influenceShare = {};
    } else {
      region.influenceShare = Object.fromEntries(
        entries.map(([groupId, points]) => [groupId, points / totalPoints]),
      );
    }
    region.marketStats.lastUpdatedTick = state.clock.tick;
  }
}

export function updateInfluenceMonth(state) {
  if (!state.world.regions) return;
  for (const region of Object.values(state.world.regions)) {
    const previous = region.influence ?? {};
    const next = {};
    for (const [groupId, points] of Object.entries(previous)) {
      if (!state.world.groups[groupId] || state.world.groups[groupId].status !== 'active') continue;
      next[groupId] = Math.max(0, points * DECAY);
    }
    region.influence = next;
  }
  resetRegionMarketStats(state);
  for (const group of Object.values(state.world.groups)) {
    if (group.status !== 'active') continue;
    for (const company of activeCompaniesOfGroup(state, group.id)) {
      accumulateRegionStats(state, company, group.id);
    }
  }
  normalizeRegionStats(state);

  for (const group of Object.values(state.world.groups)) {
    if (group.status !== 'active') continue;
    let influenceScore = 0;
    let regionsTop5 = 0;
    let regionsPresent = 0;
    for (const region of Object.values(state.world.regions)) {
      const share = region.influenceShare?.[group.id] ?? 0;
      if (share > 0) {
        regionsPresent += 1;
        influenceScore += share * (0.5 + region.gdp / 1100) * (0.8 + region.population / 500);
      }
      const ranked = Object.entries(region.influenceShare ?? {}).sort((a, b) => b[1] - a[1]);
      const rank = ranked.findIndex(([groupId]) => groupId === group.id);
      if (rank >= 0 && rank < 5) regionsTop5 += 1;
    }
    group.metrics = group.metrics ?? {};
    group.metrics.influence = roundTo(influenceScore, 2);
    group.metrics.regionsPresent = regionsPresent;
    group.metrics.regionsTop5 = regionsTop5;
  }
}

export function regionInfluenceLeader(state, regionId) {
  const region = state.world.regions[regionId];
  if (!region) return null;
  const entries = Object.entries(region.influenceShare ?? {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return null;
  const [groupId, share] = entries[0];
  const group = state.world.groups[groupId];
  return group ? { group, share, rank: 1 } : null;
}

export function regionInfluenceRanking(state, regionId, limit = 5) {
  const region = state.world.regions[regionId];
  if (!region) return [];
  return Object.entries(region.influenceShare ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([groupId, share], index) => ({
      group: state.world.groups[groupId],
      share: clamp(share, 0, 1),
      rank: index + 1,
    }))
    .filter((item) => Boolean(item.group));
}

export function regionMarketCompetition(state, regionId) {
  const region = state.world.regions[regionId];
  if (!region) return null;
  const stats = region.marketStats ?? {};
  const groups = Object.entries(stats.groupShare ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([groupId, share]) => ({
      group: state.world.groups[groupId],
      share,
      sales: stats.groupSales?.[groupId] ?? 0,
    }))
    .filter((item) => item.group);
  const industries = Object.entries(stats.industryShare ?? {}).map(([industryId, shares]) => {
    const ranked = Object.entries(shares)
      .sort((a, b) => b[1] - a[1])
      .map(([groupId, share]) => ({
        group: state.world.groups[groupId],
        share,
      }))
      .filter((item) => item.group);
    return {
      industryId,
      sales: stats.industrySales?.[industryId] ?? 0,
      leader: ranked[0] ?? null,
      shares: ranked.slice(0, 4),
    };
  });
  return {
    ...stats,
    groups,
    industries,
    companyCount: stats.companyCount ?? 0,
  };
}

/** 投资、品牌推广等行动直接注入影响力点数。 */
export function addRegionalInfluence(state, groupId, regionId, points) {
  const region = state.world.regions[regionId];
  if (!region || !Number.isFinite(points)) return 0;
  region.influence = region.influence ?? {};
  region.influence[groupId] = (region.influence[groupId] ?? 0) + Math.max(0, points);
  const total = Object.values(region.influence).reduce((sum, value) => sum + value, 0);
  if (total > 0) {
    region.influenceShare = Object.fromEntries(
      Object.entries(region.influence).map(([id, value]) => [id, value / total]),
    );
  }
  return region.influence[groupId];
}

export function influenceTier(share) {
  if (share >= 0.34) return { label: '主导', tone: 'dominant' };
  if (share >= 0.2) return { label: '强势', tone: 'strong' };
  if (share >= 0.1) return { label: '活跃', tone: 'active' };
  if (share > 0.02) return { label: '试水', tone: 'exploring' };
  return { label: '未进入', tone: 'absent' };
}
