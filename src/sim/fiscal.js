/**
 * 财政与税收归集。
 * ------------------------------------------------------------------
 * 游戏只追踪“重点企业市场”的税基，因此政府支出不能直接按真实 GDP
 * 比例消耗，否则会与市场规模脱节。第一版把财政支出锚定在税收收入，
 * 用赤字/盈余影响稳定性、基础设施与信用环境。
 */
import { COUNTRIES } from '../data/countries.js';
import { clamp, roundTo } from '../core/format.js';
import { ruleEnabled } from '../data/settings.js';

export function ensureFiscal(state) {
  state.world.fiscal = state.world.fiscal ?? {
    totalRevenue: 0,
    totalSpending: 0,
    balance: 0,
    lastUpdatedTick: 0,
  };
  for (const definition of COUNTRIES) {
    const country = state.world.countries[definition.id];
    if (!country) continue;
    country.fiscal = country.fiscal ?? {
      revenue: { corporate: 0, consumption: 0, tariff: 0, property: 0, total: 0 },
      spending: 0,
      balance: 0,
      debt: 0,
      taxBurden: 0,
      lastUpdatedTick: 0,
    };
    country.fiscal.monthAccrual = country.fiscal.monthAccrual ?? {
      corporate: 0,
      consumption: 0,
      tariff: 0,
      property: 0,
    };
  }
  state.world.fiscal.monthAccrual = state.world.fiscal.monthAccrual ?? {
    corporate: 0,
    consumption: 0,
    tariff: 0,
    property: 0,
  };
}

export function beginFiscalMonth(state) {
  ensureFiscal(state);
  for (const country of Object.values(state.world.countries)) {
    country.fiscal.monthAccrual = {
      corporate: 0,
      consumption: 0,
      tariff: 0,
      property: 0,
    };
  }
  state.world.fiscal.monthAccrual = { corporate: 0, consumption: 0, tariff: 0, property: 0 };
}

export function recordTaxRevenue(state, countryId, type, amount) {
  if (!ruleEnabled(state, 'corporateTax')) return;
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric <= 0) return;
  ensureFiscal(state);
  const country = state.world.countries[countryId];
  if (!country) return;
  const key = ['corporate', 'consumption', 'tariff', 'property'].includes(type) ? type : 'corporate';
  country.fiscal.monthAccrual[key] = roundTo((country.fiscal.monthAccrual[key] ?? 0) + numeric, 2);
  state.world.fiscal.monthAccrual[key] = roundTo(
    (state.world.fiscal.monthAccrual[key] ?? 0) + numeric,
    2,
  );
}

export function finalizeFiscalMonth(state) {
  if (!ruleEnabled(state, 'corporateTax')) return;
  ensureFiscal(state);
  let totalRevenue = 0;
  let totalSpending = 0;
  for (const definition of COUNTRIES) {
    const country = state.world.countries[definition.id];
    if (!country) continue;
    const accrual = country.fiscal.monthAccrual ?? {};
    const revenue =
      (accrual.corporate ?? 0) +
      (accrual.consumption ?? 0) +
      (accrual.tariff ?? 0) +
      (accrual.property ?? 0);
    const spending = revenue * 0.94 + 0.8;
    const balance = revenue - spending;
    country.fiscal.revenue = {
      corporate: roundTo(accrual.corporate ?? 0, 2),
      consumption: roundTo(accrual.consumption ?? 0, 2),
      tariff: roundTo(accrual.tariff ?? 0, 2),
      property: roundTo(accrual.property ?? 0, 2),
      total: roundTo(revenue, 2),
    };
    country.fiscal.spending = roundTo(spending, 2);
    country.fiscal.balance = roundTo(balance, 2);
    country.fiscal.debt = roundTo(Math.max(0, (country.fiscal.debt ?? 0) - balance), 2);
    country.fiscal.taxBurden = roundTo(
      revenue / Math.max(1, country.gdp * 1000 * 0.02),
      4,
    );
    country.fiscal.lastUpdatedTick = state.clock.tick;
    // 财政结余的少量比例转化为公共能力，赤字则轻微拖累稳定度。
    const capacity = country.fiscalCapacity ?? 0.6;
    if (balance > 0) {
      const invest = balance * 0.06 * capacity;
      country.stability = clamp(country.stability + invest * 0.03, 10, 99);
    } else {
      country.stability = clamp(country.stability + balance * 0.0008, 10, 99);
    }
    totalRevenue += revenue;
    totalSpending += spending;
  }
  state.world.fiscal.totalRevenue = roundTo(totalRevenue, 2);
  state.world.fiscal.totalSpending = roundTo(totalSpending, 2);
  state.world.fiscal.balance = roundTo(totalRevenue - totalSpending, 2);
  state.world.fiscal.lastUpdatedTick = state.clock.tick;
}

export function countryFiscalSummary(state, countryId) {
  const country = state.world.countries[countryId];
  if (!country) return null;
  return {
    ...country.fiscal,
    consumptionTax: country.consumptionTax,
    propertyTax: country.propertyTax,
    tariffRate: country.tariffRate,
    corporateTax: country.taxRate,
  };
}
