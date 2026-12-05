/**
 * AI 经理与职业经理人市场。
 * ------------------------------------------------------------------
 * 经理能力不是装饰：财务、运营、研发、营销、人力资源与战略能力会影响
 * 自动化经营的决策质量、成本与执行偏差。低能力经理的自动化结果会出现
 * 更明显的误差，而不是照剧本完美执行。
 */
import { MANAGER_PREFERENCES, MANAGER_SKILLS } from '../data/economy.js';
import { givenNamePool, familyNamePool } from '../data/names.js';
import { RNG } from '../core/rng.js';
import { clamp, roundTo } from '../core/format.js';

function makeManager(state, company, index) {
  const rng = new RNG(`${state.config.basic.seed}:manager:${company.id}:${index}`);
  const given = rng.pick(givenNamePool(company.countryId));
  const family = rng.pick(familyNamePool(company.countryId));
  const region = state.world.regions[company.regionId];
  const preference = rng.pick(MANAGER_PREFERENCES);
  const base = 38 + (region?.skill ?? 55) * 0.3 + (company.brand ?? 40) * 0.12 + rng.range(-9, 13);
  const skills = {};
  for (const skill of MANAGER_SKILLS) {
    const fit =
      skill.id === 'operations' ? 4 : skill.id === 'finance' ? 2 : skill.id === 'strategy' ? 3 : 0;
    skills[skill.id] = Math.round(clamp(base + fit + rng.range(-13, 14), 18, 96)) / 100;
  }
  const overall = roundTo(
    MANAGER_SKILLS.reduce((total, skill) => total + skills[skill.id] * skill.weight, 0) /
      MANAGER_SKILLS.reduce((total, skill) => total + skill.weight, 0),
    3,
  );
  const salary = roundTo(0.055 + overall * 0.16 + rng.range(0, 0.02), 3);
  return {
    id: `mgr-${company.id}-${index + 1}`,
    name: `${given}·${family}`,
    age: rng.int(34, 61),
    preferenceId: preference.id,
    preferenceName: preference.name,
    preferenceDetail: preference.detail,
    riskTolerance: roundTo(clamp(preference.risk + rng.range(-0.1, 0.1), 0.05, 0.95), 2),
    growthBias: roundTo(clamp(preference.growth + rng.range(-0.1, 0.1), 0.05, 0.95), 2),
    rndBias: roundTo(clamp(preference.rnd + rng.range(-0.1, 0.1), 0.05, 0.95), 2),
    skills,
    overall,
    salary,
    signingBonus: roundTo(salary * 3, 2),
  };
}

export function ensureManagers(state) {
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active') continue;
    company.managerCandidates = Array.isArray(company.managerCandidates) ? company.managerCandidates : [];
    if (!company.managerCandidates.length) {
      company.managerCandidates = [0, 1, 2].map((index) => makeManager(state, company, index));
    }
    // AI 的重要企业会自动拥有职业经理；玩家企业保留候选池，由玩家决定何时聘请。
    if (!company.manager && !company.isPlayerOwned && (company.assets ?? 0) > 45) {
      company.manager = company.managerCandidates[0];
      company.manager.hiredTick = 0;
      company.manager.salary = company.manager.salary;
    }
  }
}

export function managerSkill(company, skillId) {
  return company.manager?.skills?.[skillId] ?? 0.42;
}

export function managerOverall(company) {
  return company.manager?.overall ?? 0.42;
}

/**
 * 由经理能力与偏好产生自动化执行偏差。偏差在 0.82–1.16 之间，
 * 低能力经理更可能做出与集团政策不一致的定价/预算选择。
 */
export function managerDecisionNoise(company, rng, topic = 'operations') {
  const skillMap = {
    pricing: 'marketing',
    rnd: 'rnd',
    hiring: 'hr',
    investment: 'finance',
    expansion: 'strategy',
    operations: 'operations',
    finance: 'finance',
    strategy: 'strategy',
  };
  const skill = managerSkill(company, skillMap[topic] ?? 'operations');
  const personalBias =
    topic === 'rnd'
      ? (company.manager?.rndBias ?? 0.5) - 0.5
      : topic === 'expansion'
        ? (company.manager?.growthBias ?? 0.5) - 0.5
        : 0;
  return roundTo(clamp(1 + rng.normal(0, (1 - skill) * 0.14) + personalBias * 0.12, 0.82, 1.16), 3);
}

export function hireManager(state, company, managerId) {
  const candidate = company.managerCandidates?.find((item) => item.id === managerId);
  if (!candidate) return { ok: false, message: '找不到这位候选经理。' };
  if (company.manager) return { ok: false, message: '企业已有经理，请先解聘。' };
  if (candidate.signingBonus > (company.cash ?? 0)) return { ok: false, message: '企业现金不足以支付签约金。' };
  company.cash = roundTo(company.cash - candidate.signingBonus, 2);
  company.manager = { ...candidate, hiredTick: state.clock.tick };
  company.manager.salary = candidate.salary;
  state.world.stats.managersHired = (state.world.stats.managersHired ?? 0) + 1;
  return {
    ok: true,
    manager: company.manager,
    cost: candidate.signingBonus,
    message: `${candidate.name}出任${company.name}经理。`,
  };
}

export function fireManager(state, company) {
  if (!company.manager) return { ok: false, message: '企业没有在任经理。' };
  const compensation = roundTo((company.manager.salary ?? 0.1) * 2, 2);
  if (compensation > (company.cash ?? 0)) return { ok: false, message: '现金不足，无法支付解约补偿。' };
  company.cash = roundTo(company.cash - compensation, 2);
  const former = company.manager;
  company.manager = null;
  return {
    ok: true,
    cost: compensation,
    message: `${former.name}已离任，支付补偿 ${compensation.toFixed(2)}M¤。`,
  };
}

export function managerSummary(company) {
  if (!company.manager) return null;
  return {
    ...company.manager,
    skills: Object.entries(company.manager.skills ?? {}).map(([id, value]) => {
      const definition = MANAGER_SKILLS.find((skill) => skill.id === id);
      return { id, name: definition?.name ?? id, value, percentage: Math.round(value * 100) };
    }),
  };
}

export function managerCostMultiplier(company) {
  if (!company.manager) return 1;
  const ops = company.manager.skills?.operations ?? 0.5;
  const finance = company.manager.skills?.finance ?? 0.5;
  return roundTo(1 - (ops - 0.5) * 0.045 - (finance - 0.5) * 0.018, 4);
}
