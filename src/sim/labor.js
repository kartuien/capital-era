/**
 * 劳动力市场与企业用工。
 * ------------------------------------------------------------------
 * 月度顺序：
 * 1. 月初根据上一月企业需求更新区域工资、失业、人才池与招聘摩擦；
 * 2. 市场撮合使用“有效产能”（受在岗率、技能与设备维护影响）；
 * 3. 月底企业按订单、工资和现金招聘/裁员/培训，并记录人工成本。
 *
 * 员工数、工资与人口使用游戏化单位。区域就业总量表示宏观劳动力市场，
 * 重点企业员工只是其中的一部分，因此不把二者直接相减。
 */
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { LABOR_CONFIG } from '../data/economy.js';
import { clamp, roundTo } from '../core/format.js';
import { refreshCountryLaborAggregates } from './institutions.js';

function activeCompaniesInRegion(state, regionId) {
  return Object.values(state.world.companies).filter(
    (company) => company.status === 'active' && company.regionId === regionId,
  );
}

export function requiredEmployeesFor(company, region) {
  const industry = INDUSTRY_BY_ID[company.industryId];
  const perCapacity = (industry?.capitalIntensity ?? 1) > 1 ? 18 : 24;
  const skillFactor = 1.35 - (region?.skill ?? 60) / 150;
  const automationFactor = 1 - (company.production?.automation ?? 0);
  return Math.max(5, Math.round((company.nominalCapacity ?? company.capacity ?? 1) * perCapacity * skillFactor * automationFactor));
}

export function effectiveCapacityOf(company) {
  const staffing = clamp(company.staffingRatio ?? 1, 0.35, 1.12);
  const equipment = company.production?.equipmentQuality ?? 0.88;
  const maintenance = clamp(company.production?.maintenanceRate ?? 0.012, 0.002, 0.04);
  const skill = clamp((company.workforce?.skill ?? 60) / 100, 0.25, 1);
  const productionStyle = company.automationPreferences?.production ?? 'demand';
  const styleFactor =
    productionStyle === 'efficiency' ? 1.035 : productionStyle === 'buffer' ? 0.985 : 1;
  return Math.max(
    0.2,
    (company.capacity ?? 1) *
      staffing *
      (0.78 + equipment * 0.16 + maintenance * 2) *
      (0.92 + skill * 0.12) *
      styleFactor,
  );
}

export function updateLaborMarketMonth(state, rng) {
  for (const region of Object.values(state.world.regions)) {
    const country = state.world.countries[region.countryId];
    if (!country) continue;
    const companies = activeCompaniesInRegion(state, region.id);
    const employees = companies.reduce((total, company) => total + (company.workforce?.employees ?? company.employees ?? 0), 0);
    const previous = region.labor?.lastCompanyEmployees ?? employees;
    const demandGrowth = previous > 0 ? clamp((employees - previous) / previous, -0.4, 0.4) : 0;
    const unemployment = clamp(region.unemployment, 1.2, 26);
    const tightness = clamp((7.5 - unemployment) / 16 + demandGrowth * 0.8 + (region.training - 50) / 380, 0.02, 0.95);
    const monthlyInflation = (country.inflation ?? 0.03) / 12;
    const wageGrowth = clamp(monthlyInflation * 0.58 + tightness * 0.0014 + rng.normal(0, 0.0005), -0.006, 0.025);
    region.wageLevel = clamp(roundTo(region.wageLevel * (1 + wageGrowth), 2), 10, 100);
    region.labor = region.labor ?? {};
    region.labor.laborSupply = roundTo(region.laborForce, 4);
    const participation = clamp(0.48 + region.training / 500 + region.consumerPower / 1600, 0.38, 0.68);
    region.labor.participation = roundTo(participation, 3);
    const employed = region.laborForce * (1 - unemployment / 100);
    region.labor.employed = roundTo(employed, 4);
    region.labor.employees = roundTo(employed, 4);
    region.labor.companyEmployees = roundTo(employees, 1);
    region.labor.unemployed = roundTo(Math.max(0, region.laborForce - employed), 4);
    region.labor.vacancies = roundTo(employees * (0.014 + tightness * 0.075) + demandGrowth * employees * 0.2, 1);
    region.labor.skillPool = roundTo(
      clamp(region.skill * (0.48 + region.training / 190) + (region.training - 50) * 0.22, 10, 98),
      2,
    );
    region.labor.talentPool = roundTo(
      region.laborForce * (0.008 + region.training / 5200 + tightness * 0.004),
      4,
    );
    region.labor.averageWage = roundTo(0.014 + (region.wageLevel / 100) * 0.128, 4);
    region.labor.recruitmentCost = roundTo(
      (0.00028 + (region.wageLevel / 100) * 0.0016) * (1 + tightness * 0.8),
      5,
    );
    region.labor.trainingCost = roundTo(0.11 + region.training / 300 + tightness * 0.08, 3);
    region.labor.wageGrowth = roundTo(wageGrowth, 5);
    region.labor.shortage = roundTo(tightness, 4);
    region.labor.lastCompanyEmployees = employees;
    region.labor.lastUpdatedTick = state.clock.tick;
    region.marketStats = region.marketStats ?? {};
    region.marketStats.employment = roundTo(employees, 1);
    region.marketStats.companyCount = companies.length;
  }
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active' || !company.workforce) continue;
    const region = state.world.regions[company.regionId];
    if (!region) continue;
    company.workforce.requiredEmployees = requiredEmployeesFor(company, region);
    company.workforce.staffingRatio = roundTo(
      clamp(company.workforce.employees / Math.max(1, company.workforce.requiredEmployees), 0.35, 1.15),
      4,
    );
    company.staffingRatio = company.workforce.staffingRatio;
    company.production = company.production ?? {};
    company.production.effectiveCapacity = roundTo(effectiveCapacityOf(company), 2);
  }
  refreshCountryLaborAggregates(state);
}

function adjustMonthlyCosts(company, cost, detail) {
  if (cost <= 0) return 0;
  const available = Math.max(0, company.cash ?? 0);
  const paid = Math.min(cost, available);
  if (paid <= 0) return 0;
  company.cash = roundTo(company.cash - paid, 2);
  company.equity = roundTo((company.equity ?? 0) - paid, 2);
  company.monthly = company.monthly ?? {};
  company.monthly.costs = roundTo((company.monthly.costs ?? 0) + paid, 2);
  company.monthly.profit = roundTo((company.monthly.profit ?? 0) - paid, 2);
  company.monthly.workforceCost = roundTo((company.monthly.workforceCost ?? 0) + paid, 2);
  company.workforce.lastCost = detail;
  return paid;
}

export function updateCompanyWorkforceMonth(state, rng) {
  let hires = 0;
  let layoffs = 0;
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active') continue;
    const region = state.world.regions[company.regionId];
    const industry = INDUSTRY_BY_ID[company.industryId];
    if (!region || !industry) continue;
    const workforce = company.workforce;
    if (!workforce) continue;
    workforce.requiredEmployees = requiredEmployeesFor(company, region);
    company.employees = workforce.employees;
    const utilization = company.utilization ?? 0.75;
    const targetStaffing = clamp(
      0.76 + utilization * 0.31 + (workforce.skill - 60) / 800 - (region.unemployment - 6) / 180,
      0.62,
      1.08,
    );
    const targetEmployees = Math.max(4, Math.round(workforce.requiredEmployees * targetStaffing));
    const gap = targetEmployees - workforce.employees;
    const cash = Math.max(0, company.cash ?? 0);
    let recruitment = 0;
    let severance = 0;

    if (gap > 0) {
      const hiringStyle = company.automationPreferences?.hiring ?? 'steady';
      const styleFactor = hiringStyle === 'expand' ? 1.35 : hiringStyle === 'lean' ? 0.55 : hiringStyle === 'talent' ? 0.9 : 1;
      const availableHire = Math.max(
        0,
        Math.round(
          (workforce.employees * LABOR_CONFIG.maxMonthlyHireRatio + 4) *
            styleFactor *
            (0.45 + region.unemployment / 16) *
            (0.7 + region.training / 180),
        ),
      );
      const hireCount = Math.min(gap, availableHire);
      const perHire = region.labor?.recruitmentCost ?? 0.001;
      if (hireCount > 0 && perHire * hireCount <= cash * 0.15) {
        const skillPool = region.labor?.skillPool ?? region.skill;
        workforce.skill = roundTo(
          (workforce.skill * workforce.employees + skillPool * hireCount) / Math.max(1, workforce.employees + hireCount),
          2,
        );
        workforce.employees += hireCount;
        recruitment = perHire * hireCount;
        hires += hireCount;
        workforce.vacancies = Math.max(0, gap - hireCount);
      }
    } else if (gap < 0) {
      const layoffCount = Math.min(workforce.employees - 4, Math.abs(gap));
      if (utilization < 0.7 && layoffCount > 0) {
        const monthlyWage = (region.labor?.averageWage ?? 0.05) / 12;
        severance = layoffCount * monthlyWage * LABOR_CONFIG.severanceMonths;
        if (severance <= cash * 0.25) {
          workforce.employees -= layoffCount;
          layoffs += layoffCount;
          region.unemployment = clamp(region.unemployment + (layoffCount / Math.max(100, workforce.requiredEmployees)) * 0.4, 1.8, 28);
        }
      }
    }

    const trainingStyle = company.automationPreferences?.training ?? 'standard';
    const trainingRate =
      styleCostTrainingRate(trainingStyle) +
      (company.automationPreferences?.trainingBudgetRate ?? 0.008) * 0.4;
    const trainingBudget = Math.min(
      Math.max(0, (company.monthly?.revenue ?? 0) * trainingRate),
      Math.max(0, (company.cash ?? 0) * 0.025),
    );
    if (trainingBudget > 0.05 && workforce.skill < 96) {
      const trainingEfficiency = 0.58 + region.training / 180 + (company.manager?.skills?.hr ?? 0.5) * 0.4;
      const gain = clamp((trainingBudget * trainingEfficiency) / Math.max(1, workforce.employees * 0.018), 0.01, 1.6);
      workforce.skill = roundTo(clamp(workforce.skill + gain, 5, 99), 2);
      company.employees = workforce.employees;
    }
    const trainingCost = trainingBudget > 0.05 ? trainingBudget : 0;
    const managerCost = company.manager?.salary ?? 0;
    const totalCost = recruitment + severance + trainingCost + managerCost;
    const paid = adjustMonthlyCosts(company, totalCost, {
      recruitment: roundTo(recruitment, 3),
      severance: roundTo(severance, 3),
      training: roundTo(trainingCost, 3),
      manager: roundTo(managerCost, 3),
    });
    workforce.recruitmentCost = roundTo(recruitment, 3);
    workforce.trainingCost = roundTo(trainingCost, 3);
    workforce.managerCost = roundTo(managerCost, 3);
    workforce.wageBill = roundTo(workforce.employees * (region.labor?.averageWage ?? 0.05) / 12, 2);
    workforce.staffingRatio = roundTo(clamp(workforce.employees / Math.max(1, workforce.requiredEmployees), 0.35, 1.15), 4);
    workforce.morale = clamp(
      roundTo(
        (workforce.morale ?? 64) +
          (trainingCost > 0.2 ? 0.3 : -0.08) -
          (layoffs > 0 ? 0.4 : 0) +
          rng.normal(0, 0.18),
        2,
      ),
      35,
      98,
    );
    workforce.lastUpdatedTick = state.clock.tick;
    company.staffingRatio = workforce.staffingRatio;
    company.production = company.production ?? {};
    company.production.effectiveCapacity = roundTo(effectiveCapacityOf(company), 2);
    company.production.maintenanceRate = clamp(
      company.production.maintenanceRate ??
        (company.automationPreferences?.maintenance === 'high' ? 0.026 : 0.012),
      0.002,
      0.04,
    );
    if (company.production.equipmentQuality < 0.96) {
      company.production.equipmentQuality = roundTo(
        clamp(company.production.equipmentQuality + company.production.maintenanceRate * 0.08, 0.35, 0.99),
        4,
      );
    }
  }
  return { hires, layoffs };
}

function styleCostTrainingRate(style) {
  if (style === 'intensive') return 0.012;
  if (style === 'minimal') return 0.0015;
  return 0.005;
}

export function hireEmployees(state, { companyId, count }) {
  const company = state.world.companies[companyId];
  if (!company || !company.workforce) return { ok: false, message: '企业不存在。' };
  const region = state.world.regions[company.regionId];
  const numeric = Math.max(1, Math.round(Number(count)));
  if (!Number.isFinite(numeric)) return { ok: false, message: '招聘人数无效。' };
  const cost = numeric * (region.labor?.recruitmentCost ?? 0.001);
  if (cost > (company.cash ?? 0)) return { ok: false, message: '企业现金不足。' };
  company.cash = roundTo(company.cash - cost, 2);
  company.workforce.employees += numeric;
  company.employees = company.workforce.employees;
  company.workforce.skill = roundTo(
    (company.workforce.skill * (company.workforce.employees - numeric) +
      (region.labor?.skillPool ?? region.skill) * numeric) /
      Math.max(1, company.workforce.employees),
    2,
  );
  company.workforce.staffingRatio = roundTo(company.workforce.employees / Math.max(1, company.workforce.requiredEmployees), 4);
  company.staffingRatio = company.workforce.staffingRatio;
  company.production.effectiveCapacity = roundTo(effectiveCapacityOf(company), 2);
  return { ok: true, count: numeric, cost: roundTo(cost, 2), message: `已招聘 ${numeric} 名员工。` };
}

export function trainEmployees(state, { companyId, amount }) {
  const company = state.world.companies[companyId];
  if (!company || !company.workforce) return { ok: false, message: '企业不存在。' };
  const numeric = roundTo(Number(amount), 2);
  if (!Number.isFinite(numeric) || numeric < 0.2) return { ok: false, message: '培训预算至少 0.2M¤。' };
  if (numeric > (company.cash ?? 0)) return { ok: false, message: '企业现金不足。' };
  const region = state.world.regions[company.regionId];
  const gain = clamp(Math.sqrt(numeric) * (0.22 + region.training / 260), 0.1, 2.8);
  company.cash = roundTo(company.cash - numeric, 2);
  company.workforce.skill = roundTo(clamp(company.workforce.skill + gain, 5, 99), 2);
  company.workforce.morale = clamp((company.workforce.morale ?? 64) + 0.4, 20, 99);
  company.production.effectiveCapacity = roundTo(effectiveCapacityOf(company), 2);
  return { ok: true, gain: roundTo(gain, 2), cost: numeric, message: `培训完成，员工技能 +${gain.toFixed(1)}。` };
}

export function layoffEmployees(state, { companyId, count }) {
  const company = state.world.companies[companyId];
  if (!company || !company.workforce) return { ok: false, message: '企业不存在。' };
  const numeric = Math.max(1, Math.round(Number(count)));
  if (!Number.isFinite(numeric)) return { ok: false, message: '裁员人数无效。' };
  const maxLayoff = Math.max(0, company.workforce.employees - 4);
  const actual = Math.min(numeric, maxLayoff);
  if (actual <= 0) return { ok: false, message: '企业没有可裁减的员工。' };
  const region = state.world.regions[company.regionId];
  const severance = actual * (region.labor?.averageWage ?? 0.05) / 12 * LABOR_CONFIG.severanceMonths;
  if (severance > (company.cash ?? 0)) return { ok: false, message: '现金不足以支付遣散费。' };
  company.cash = roundTo(company.cash - severance, 2);
  company.workforce.employees -= actual;
  company.employees = company.workforce.employees;
  company.workforce.morale = clamp((company.workforce.morale ?? 64) - 2.8, 15, 99);
  region.unemployment = clamp(region.unemployment + 0.06, 1.8, 30);
  company.workforce.staffingRatio = roundTo(company.workforce.employees / Math.max(1, company.workforce.requiredEmployees), 4);
  company.staffingRatio = company.workforce.staffingRatio;
  company.production.effectiveCapacity = roundTo(effectiveCapacityOf(company), 2);
  return { ok: true, count: actual, cost: roundTo(severance, 2), message: `已裁减 ${actual} 名员工，支付遣散费 ${roundTo(severance, 2)}M¤。` };
}
