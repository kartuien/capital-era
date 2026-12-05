/**
 * 集团年度战略计划。
 * 计划是“目标与偏差”的治理工具，不直接改写市场；实际经营仍由
 * 企业、投资和自动化系统执行。
 */
import { clamp, roundTo } from '../core/format.js';
import { getPlayerCompanies, playerSnapshot } from './selectors.js';

const DEFAULT_TARGETS = Object.freeze({
  netWorth: 0,
  revenue: 0,
  profit: 0,
  debtRatio: 0.6,
  rndRatio: 0.03,
  regions: 3,
  companies: 4,
  acquisitions: 1,
});

function planYear(state) {
  return state.clock.year;
}

export function ensureStrategyPlan(state) {
  if (!state.player) return null;
  const snapshot = playerSnapshot(state);
  if (!snapshot) return null;
  if (!state.player.strategyPlan) {
    const revenue = Math.max(1, snapshot.annualizedRevenue);
    state.player.strategyPlan = {
      year: planYear(state),
      horizonYears: 1,
      targets: {
        ...DEFAULT_TARGETS,
        netWorth: roundTo(Math.max(snapshot.netWorth * 1.18, snapshot.netWorth + 30), 2),
        revenue: roundTo(revenue * 1.16, 2),
        profit: roundTo(Math.max(snapshot.annualizedProfit * 1.2, 8), 2),
        debtRatio: 0.58,
        rndRatio: 0.035,
        regions: Math.max(3, snapshot.regionsPresent),
        companies: Math.max(4, snapshot.companyCount + 1),
        acquisitions: Math.max(1, snapshot.acquisitionCount + 1),
      },
      priorities: {
        industries: [...(snapshot.group.preferredIndustries ?? [])].slice(0, 3),
        countries: [state.config.basic.hqCountryId],
        expansion: 'home',
      },
      cashReservePolicy: 0.15,
      notes: '在核心产业建立可持续现金流，再向相邻区域扩张。',
      createdAtTick: state.clock.tick,
      revisedAtTick: state.clock.tick,
    };
  }
  return state.player.strategyPlan;
}

export function strategyActuals(state) {
  const snapshot = playerSnapshot(state);
  if (!snapshot) return null;
  const companies = getPlayerCompanies(state);
  const revenue = Math.max(0, snapshot.annualizedRevenue);
  const rndSpend = companies.reduce((total, company) => total + (company.monthly?.revenue ?? 0) * (company.rndRate ?? 0) * 12, 0);
  return {
    netWorth: snapshot.netWorth,
    revenue,
    profit: snapshot.annualizedProfit,
    debtRatio: snapshot.valuation > 0 ? snapshot.debt / snapshot.valuation : 0,
    rndRatio: revenue > 0 ? rndSpend / revenue : 0,
    regions: snapshot.regionsPresent,
    companies: snapshot.companyCount,
    acquisitions: snapshot.acquisitionCount,
    cashRatio: snapshot.assets > 0 ? snapshot.cash / snapshot.assets : 0,
    margin: snapshot.margin,
    employees: snapshot.employees,
  };
}

function progressFor(actual, target, direction = 'up') {
  if (!Number.isFinite(target) || target <= 0) return 0;
  const value = direction === 'down' ? (target > 0 ? target / Math.max(0.001, actual) : 0) : actual / target;
  return clamp(value, 0, 1.35);
}

export function strategyPlanProgress(state) {
  const plan = ensureStrategyPlan(state);
  const actual = strategyActuals(state);
  if (!plan || !actual) return null;
  const items = [
    { id: 'netWorth', label: '集团净值', actual: actual.netWorth, target: plan.targets.netWorth, direction: 'up', unit: 'money' },
    { id: 'revenue', label: '年化营收', actual: actual.revenue, target: plan.targets.revenue, direction: 'up', unit: 'money' },
    { id: 'profit', label: '年化利润', actual: actual.profit, target: plan.targets.profit, direction: 'up', unit: 'money' },
    { id: 'debtRatio', label: '负债 / 估值', actual: actual.debtRatio, target: plan.targets.debtRatio, direction: 'down', unit: 'percent' },
    { id: 'rndRatio', label: '研发 / 营收', actual: actual.rndRatio, target: plan.targets.rndRatio, direction: 'up', unit: 'percent' },
    { id: 'regions', label: '覆盖区域', actual: actual.regions, target: plan.targets.regions, direction: 'up', unit: 'number' },
    { id: 'companies', label: '旗下企业', actual: actual.companies, target: plan.targets.companies, direction: 'up', unit: 'number' },
    { id: 'acquisitions', label: '完成收购', actual: actual.acquisitions, target: plan.targets.acquisitions ?? 1, direction: 'up', unit: 'number' },
  ];
  return {
    plan,
    actual,
    items: items.map((item) => ({
      ...item,
      progress: progressFor(item.actual, item.target, item.direction),
      variance: item.direction === 'down' ? item.target - item.actual : item.actual - item.target,
      status:
        item.direction === 'down'
          ? item.actual <= item.target
            ? 'on-track'
            : item.actual <= item.target * 1.15
              ? 'watch'
              : 'off-track'
          : item.actual >= item.target
            ? 'on-track'
            : item.actual >= item.target * 0.82
              ? 'watch'
              : 'off-track',
    })),
  };
}

export function actionUpdateStrategyPlan(state, payload = {}) {
  const plan = ensureStrategyPlan(state);
  if (!plan) return { ok: false, message: '战略计划尚未初始化。' };
  const targets = payload.targets ?? {};
  const priorities = payload.priorities ?? {};
  for (const [key, value] of Object.entries(targets)) {
    if (!(key in plan.targets)) continue;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return { ok: false, message: '目标数值无效。' };
    if (key === 'debtRatio' || key === 'rndRatio') {
      plan.targets[key] = roundTo(clamp(numeric, 0, 1), 4);
    } else {
      plan.targets[key] = roundTo(Math.max(0, numeric), 2);
    }
  }
  if (Array.isArray(priorities.industries)) plan.priorities.industries = priorities.industries.slice(0, 4);
  if (Array.isArray(priorities.countries)) plan.priorities.countries = priorities.countries.slice(0, 4);
  if (['home', 'regional', 'global'].includes(priorities.expansion)) plan.priorities.expansion = priorities.expansion;
  if (payload.cashReservePolicy != null) plan.cashReservePolicy = roundTo(clamp(Number(payload.cashReservePolicy), 0.03, 0.7), 4);
  if (typeof payload.notes === 'string') plan.notes = payload.notes.slice(0, 280);
  if (payload.horizonYears) plan.horizonYears = clamp(Math.round(Number(payload.horizonYears)), 1, 3);
  plan.revisedAtTick = state.clock.tick;
  plan.year = planYear(state);
  return { ok: true, message: '战略计划已更新，进度将按实际经营自动核对。', plan };
}
