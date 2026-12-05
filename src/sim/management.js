/**
 * 集团管理成本与组织能力。
 * ------------------------------------------------------------------
 * 规模不是免费的增长：公司数量、跨区域经营、海外业务和信息链条都会
 * 消耗总部管理能力。区域总部、管理体系和资深高管可以扩容；管理能力
 * 不足会把成本与协调摩擦传导给旗下企业。
 */
import { MANAGEMENT_CONFIG } from '../data/economy.js';
import { getRegionsOfCountry } from '../data/regions.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export function computeManagementSpan(state, group) {
  const companies = (group.companyIds ?? [])
    .map((id) => state.world.companies[id])
    .filter((company) => company?.status === 'active');
  const countries = new Set(companies.flatMap((company) => company.footprint ?? [company.countryId]));
  const regions = new Set(companies.map((company) => company.regionId));
  const portfolio = Object.keys(group.equityHoldings ?? {}).length;
  return {
    companies: companies.length,
    countries: countries.size,
    regions: regions.size,
    portfolio,
    span:
      companies.length * MANAGEMENT_CONFIG.spanPerCompany +
      countries.size * MANAGEMENT_CONFIG.spanPerCountry +
      regions.size * MANAGEMENT_CONFIG.spanPerRegion +
      portfolio * 0.22,
  };
}

export function managementCapacity(state, group) {
  const management = group.management ?? {};
  const systems = MANAGEMENT_CONFIG.systemLevels.find((level) => level.level === (management.systemsLevel ?? 0));
  return roundTo(
    MANAGEMENT_CONFIG.baseCapacity +
      (group.managementQuality ?? 60) * 0.075 +
      (management.systemsLevel ?? 0) * 0.9 +
      (management.regionalHQs?.length ?? 0) * MANAGEMENT_CONFIG.regionalHQCapacity +
      (management.executives?.length ?? 0) * 0.55 +
      (systems?.capacity ?? 0) * 0.4,
    2,
  );
}

export function computeManagementOverhead(state, group, revenue) {
  const spanInfo = computeManagementSpan(state, group);
  const capacity = managementCapacity(state, group);
  const utilization = capacity > 0 ? spanInfo.span / capacity : 2;
  const quality = clamp((group.managementQuality ?? 60) / 100, 0.1, 1);
  const systems = group.management?.systemsLevel ?? 0;
  const hqCount = group.management?.regionalHQs?.length ?? 0;
  const base = MANAGEMENT_CONFIG.overheadBase;
  const variableRate =
    MANAGEMENT_CONFIG.overheadRate +
    (1 - quality) * 0.006 +
    Math.max(0, utilization - 0.78) * 0.012;
  const overseasCost =
    Math.max(0, spanInfo.countries - 1) * (0.22 + revenue * 0.00035) * (1 - Math.min(0.45, hqCount * 0.08));
  const executiveSalaries = (group.management?.executives ?? []).reduce(
    (total, executive) => total + (executive.salary ?? 0),
    0,
  );
  const hqUpkeep = hqCount * 0.08;
  const systemUpkeep = (group.management?.systemsLevel ?? 0) * 0.04;
  const overhead =
    base +
    revenue * variableRate +
    spanInfo.companies * 0.06 +
    overseasCost +
    executiveSalaries +
    hqUpkeep +
    systemUpkeep;
  const coordinationPenalty = clamp(
    Math.max(0, utilization - 0.92) * 0.055 + (1 - quality) * 0.018 - systems * 0.002,
    0,
    0.14,
  );
  return {
    ...spanInfo,
    capacity,
    utilization: roundTo(utilization, 4),
    overhead: roundTo(primeSafe(overhead), 2),
    coordinationPenalty: roundTo(coordinationPenalty, 4),
    variableRate: roundTo(variableRate, 5),
    overseasCost: roundTo(overseasCost, 2),
    executiveSalaries: roundTo(executiveSalaries, 2),
    hqUpkeep: roundTo(hqUpkeep, 2),
    systemUpkeep: roundTo(systemUpkeep, 2),
  };
}

function primeSafe(value) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function refreshGroupManagement(state, group, revenue) {
  if (!group.management) {
    group.management = {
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
  }
  const metrics = computeManagementOverhead(state, group, revenue);
  group.management = {
    ...group.management,
    span: roundTo(metrics.span, 2),
    companies: metrics.companies,
    countries: metrics.countries,
    regions: metrics.regions,
    capacity: metrics.capacity,
    utilization: metrics.utilization,
    overhead: metrics.overhead,
    coordinationPenalty: metrics.coordinationPenalty,
    variableRate: metrics.variableRate,
    overseasCost: metrics.overseasCost,
    lastUpdatedTick: state.clock.tick,
  };
  group.overhead = metrics.overhead;
  group.coordinationPenalty = metrics.coordinationPenalty;
  for (const companyId of group.companyIds ?? []) {
    const company = state.world.companies[companyId];
    if (company?.status === 'active') company.managementPenalty = metrics.coordinationPenalty;
  }
  return group.management;
}

/**
 * 区域总部：降低跨区域管理成本，并在当地形成长期影响力。
 * 同一区域只能建设一个总部。
 */
export function buildRegionalHeadquarters(state, group, regionId) {
  const region = state.world.regions[regionId];
  if (!region) return { ok: false, message: '区域无效。' };
  const management = group.management;
  if (!management) return { ok: false, message: '集团管理状态未初始化。' };
  if (management.regionalHQs.some((hq) => hq.regionId === regionId)) {
    return { ok: false, message: '这个区域已经有区域总部。' };
  }
  const cost = roundTo(
    MANAGEMENT_CONFIG.regionalHQCost * (0.8 + region.landCost / 180 + region.businessClimate / 280),
    2,
  );
  if (cost > (group.cash ?? 0)) return { ok: false, message: '现金不足以建设区域总部。' };
  group.cash = roundTo(group.cash - cost, 2);
  management.regionalHQs.push({
    id: `hq-${group.id}-${state.clock.tick}-${management.regionalHQs.length + 1}`,
    regionId,
    regionName: region.name,
    countryId: region.countryId,
    sinceTick: state.clock.tick,
    cost,
  });
  management.capacity = roundTo(managementCapacity(state, group), 2);
  region.development = region.development ?? {};
  region.development.managementInvestment = (region.development.managementInvestment ?? 0) + cost;
  pushEvent(state, {
    type: 'group',
    severity: 'positive',
    headline: `${group.name}在${region.name}设立区域总部`,
    body: `投入 ${cost.toFixed(2)}M¤ 建设区域管理平台。区域总部将降低跨区域协调成本，并提升集团在当地商业网络中的存在感。`,
    tags: ['区域总部', '集团管理', region.name],
    groupIds: [group.id],
    countryIds: [region.countryId],
  });
  return { ok: true, cost, region, message: `区域总部已落地${region.name}。` };
}

export function upgradeManagementSystem(state, group) {
  const management = group.management;
  if (!management) return { ok: false, message: '集团管理状态未初始化。' };
  const current = management.systemsLevel ?? 0;
  const next = MANAGEMENT_CONFIG.systemLevels.find((level) => level.level === current + 1);
  if (!next) return { ok: false, message: '管理系统已经达到本阶段上限。' };
  if (next.cost > (group.cash ?? 0)) return { ok: false, message: '现金不足。' };
  group.cash = roundTo(group.cash - next.cost, 2);
  management.systemsLevel = next.level;
  management.lastUpgradeTick = state.clock.tick;
  management.capacity = roundTo(managementCapacity(state, group), 2);
  pushEvent(state, {
    type: 'group',
    severity: 'positive',
    headline: `${group.name}上线${next.name}`,
    body: `集团投入 ${next.cost.toFixed(2)}M¤ 升级管理系统，跨区域信息流与资本配置效率得到改善。`,
    tags: ['管理系统', '组织能力'],
    groupIds: [group.id],
  });
  return { ok: true, level: next.level, name: next.name, cost: next.cost, message: `${next.name}已上线。` };
}

export function hireExecutive(state, group, { role = '战略', name = null, ability = null } = {}) {
  const management = group.management;
  if (!management) return { ok: false, message: '集团管理状态未初始化。' };
  if ((management.executives?.length ?? 0) >= 3) return { ok: false, message: '高管团队已满（最多 3 人）。' };
  const salary = roundTo(0.16 + (ability ?? 60) * 0.004, 3);
  const hireCost = roundTo(salary * 4, 2);
  if (hireCost > (group.cash ?? 0)) return { ok: false, message: '现金不足以支付签约金。' };
  group.cash = roundTo(group.cash - hireCost, 2);
  const executive = {
    id: `exec-${group.id}-${management.executives.length + 1}`,
    name: name ?? `职业经理人 ${management.executives.length + 1}`,
    role,
    ability: Math.round(clamp(ability ?? 58 + (group.managementQuality ?? 60) * 0.25, 35, 95)),
    salary,
    hiredTick: state.clock.tick,
  };
  management.executives.push(executive);
  group.managementQuality = clamp(
    roundTo((group.managementQuality ?? 60) + (executive.ability - 55) * 0.08, 1),
    25,
    97,
  );
  management.capacity = roundTo(managementCapacity(state, group), 2);
  return { ok: true, executive, cost: hireCost, message: `${executive.name}加入集团高管团队。` };
}

export function managementOverview(state) {
  const group = state.world.groups[state.player?.groupId];
  if (!group) return null;
  return {
    quality: group.managementQuality,
    ...group.management,
    spanInfo: computeManagementSpan(state, group),
    system: MANAGEMENT_CONFIG.systemLevels.find((level) => level.level === group.management?.systemsLevel) ?? null,
    nextSystem: MANAGEMENT_CONFIG.systemLevels.find((level) => level.level === (group.management?.systemsLevel ?? 0) + 1) ?? null,
  };
}
