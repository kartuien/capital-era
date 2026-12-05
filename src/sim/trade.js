/**
 * 国际贸易流、港口容量与贸易合同。
 * ------------------------------------------------------------------
 * 市场撮合决定“谁卖给谁”，本模块负责把跨国销售汇总为国家层面的
 * 出口、进口、贸易差额和港口利用率。港口容量会反过来限制下一期
 * 的海外准入，形成物流瓶颈。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import { TRADE_CONFIG } from '../data/economy.js';
import { clamp, roundTo } from '../core/format.js';
import { ruleEnabled } from '../data/settings.js';
import { refreshCountryPortCapacity } from './institutions.js';
import { pushEvent } from './events.js';

export function ensureTradeState(state) {
  state.world.trade = state.world.trade ?? {
    flows: [],
    byCountry: {},
    lastUpdatedTick: 0,
    totalExports: 0,
    totalImports: 0,
  };
  state.world.trade.flows = Array.isArray(state.world.trade.flows) ? state.world.trade.flows : [];
  for (const country of Object.values(state.world.countries)) {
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
    country.trade.monthAccrual = country.trade.monthAccrual ?? {
      exports: 0,
      imports: 0,
      byIndustry: {},
      partners: {},
    };
  }
  return state.world.trade;
}

export function beginTradeMonth(state) {
  if (!ruleEnabled(state, 'internationalTrade')) return;
  ensureTradeState(state);
  state.world.trade.flows = [];
  for (const country of Object.values(state.world.countries)) {
    country.trade.monthAccrual = { exports: 0, imports: 0, byIndustry: {}, partners: {} };
  }
  refreshCountryPortCapacity(state);
}

export function recordTradeFlow(state, { fromCountryId, toCountryId, industryId, value }) {
  if (!ruleEnabled(state, 'internationalTrade') || fromCountryId === toCountryId) return;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return;
  const trade = ensureTradeState(state);
  const from = state.world.countries[fromCountryId];
  const to = state.world.countries[toCountryId];
  if (!from || !to) return;
  from.trade.monthAccrual.exports = roundTo((from.trade.monthAccrual.exports ?? 0) + numeric, 3);
  to.trade.monthAccrual.imports = roundTo((to.trade.monthAccrual.imports ?? 0) + numeric, 3);
  from.trade.monthAccrual.byIndustry[industryId] =
    roundTo((from.trade.monthAccrual.byIndustry[industryId] ?? 0) + numeric, 3);
  to.trade.monthAccrual.byIndustry[industryId] =
    roundTo((to.trade.monthAccrual.byIndustry[industryId] ?? 0) + numeric, 3);
  const partnerKey = `${fromCountryId}->${toCountryId}`;
  trade.flows.push({
    from: fromCountryId,
    to: toCountryId,
    industryId,
    value: roundTo(numeric, 3),
  });
  from.trade.monthAccrual.partners[toCountryId] =
    roundTo((from.trade.monthAccrual.partners[toCountryId] ?? 0) + numeric, 3);
  to.trade.monthAccrual.partners[fromCountryId] =
    roundTo((to.trade.monthAccrual.partners[fromCountryId] ?? 0) + numeric, 3);
  trade.partners = trade.partners ?? {};
  trade.partners[partnerKey] = roundTo((trade.partners[partnerKey] ?? 0) + numeric, 3);
}

export function portAccessFactor(state, country) {
  if (!country?.trade) return 1;
  const utilization = country.trade.portUtilization ?? 0;
  const congestion = Math.max(0, utilization - 0.78) * 1.15;
  const capacityFactor = country.trade.portCapacity > 0 ? 1 : 0.4;
  return clamp((1 - congestion) * capacityFactor, 0.28, 1.06);
}

export function finalizeTradeMonth(state) {
  if (!ruleEnabled(state, 'internationalTrade')) return;
  const trade = ensureTradeState(state);
  let totalExports = 0;
  let totalImports = 0;
  for (const country of Object.values(state.world.countries)) {
    const accrual = country.trade.monthAccrual ?? {};
    const exports = accrual.exports ?? 0;
    const imports = accrual.imports ?? 0;
    const throughput = imports + exports * 0.55;
    country.trade.exports = roundTo(exports, 2);
    country.trade.imports = roundTo(imports, 2);
    country.trade.balance = roundTo(exports - imports, 2);
    country.trade.byIndustry = accrual.byIndustry ?? {};
    country.trade.partners = accrual.partners ?? {};
    country.trade.portUtilization = roundTo(
      clamp(throughput / Math.max(1, country.trade.portCapacity), 0, 2.4),
      4,
    );
    country.trade.throughput = roundTo(throughput, 2);
    country.trade.lastUpdatedTick = state.clock.tick;
    country.trade.history = Array.isArray(country.trade.history) ? country.trade.history : [];
    country.trade.history.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      exports: country.trade.exports,
      imports: country.trade.imports,
      balance: country.trade.balance,
      portUtilization: country.trade.portUtilization,
    });
    if (country.trade.history.length > 36) country.trade.history.shift();
    totalExports += exports;
    totalImports += imports;
  }
  trade.totalExports = roundTo(totalExports, 2);
  trade.totalImports = roundTo(totalImports, 2);
  trade.lastUpdatedTick = state.clock.tick;
  const previous = state.world.fiscal?.tradeSnapshot;
  state.world.fiscal = state.world.fiscal ?? {};
  state.world.fiscal.tradeSnapshot = {
    exports: trade.totalExports,
    imports: trade.totalImports,
    balance: roundTo(totalExports - totalImports, 2),
  };
  if (previous) {
    const delta = state.world.fiscal.tradeSnapshot.balance - (previous.balance ?? 0);
    if (Math.abs(delta) > Math.max(8, Math.abs(previous.balance ?? 0) * 2)) {
      pushEvent(state, {
        type: 'trade',
        severity: delta >= 0 ? 'positive' : 'warning',
        headline: '全球贸易差额出现明显变化',
        body: `本月全球重点企业贸易顺差约为 ${roundTo(totalExports - totalImports, 1)}M¤，较上月变化 ${roundTo(delta, 1)}M¤。港口吞吐与汇率将随后调整。`,
        tags: ['国际贸易', '港口', '汇率'],
      });
    }
  }
}

export function countryTradeSummary(state, countryId) {
  const country = state.world.countries[countryId];
  if (!country) return null;
  return {
    ...country.trade,
    openness: country.tradeOpenness,
    tariffRate: country.tariffRate,
    portCapacity: country.trade.portCapacity,
    portUtilization: country.trade.portUtilization,
  };
}

export function topTradePartners(state, countryId, limit = 4) {
  const country = state.world.countries[countryId];
  if (!country) return [];
  return Object.entries(country.trade.partners ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([partnerId, value]) => ({
      country: COUNTRY_BY_ID[partnerId],
      value,
    }))
    .filter((item) => Boolean(item.country));
}

export function tradeContractCapacity(company) {
  return Math.max(0, TRADE_CONFIG.maxContractsPerCompany - (company.contracts?.length ?? 0));
}
