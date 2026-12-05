/**
 * 月度经济编排器。
 * 顺序有意固定：区域慢变量 → 国家宏观 → 市场撮合 → 公司损益 →
 * 集团财务 / 估值 → 影响力重算 → 目标进度。
 * 后续阶段可在此加入贸易流、信贷市场和衍生品，而不改变上层接口。
 */
import { runMarketCycle, ensureMarkets, runPrimeMarketCycle } from './markets.js';
import { updateRegionsMonth } from './regions.js';
import {
  settleGroupFinances,
  updateMacroMonth,
  updatePlayerObjectives,
  updatePlayerObjectiveVisuals,
} from './finance.js';
import { updateInfluenceMonth } from './influence.js';
import { roundTo } from '../core/format.js';
import { ruleEnabled } from '../data/settings.js';
import { RNG } from '../core/rng.js';
import { pushEvent } from './events.js';
import {
  ensureFuturesMarket,
  updateFuturesMarket,
  updateFuturesPositions,
} from './futures.js';
import {
  refreshCreditRatings,
  serviceBankLoansMonth,
  updateBankingAggregates,
} from './banking.js';
import { initializePhaseTwo } from './institutions.js';
import { updateCompanyWorkforceMonth, updateLaborMarketMonth } from './labor.js';
import { updateSupplyChainMonth } from './supplyChain.js';
import { updateConsumerMonth } from './consumer.js';
import { beginFiscalMonth, finalizeFiscalMonth } from './fiscal.js';
import { beginTradeMonth, finalizeTradeMonth } from './trade.js';
import { ensureBoards } from './board.js';
import { ensureManagers } from './managers.js';
import { processAgreementsMonth } from './relations.js';
import { updateBondHoldingsMonth, updateBondMarketMonth } from './bonds.js';

/**
 * 为图表补充有限的历史上下文。
 * 这些是“游戏开始前一年”的合成月度快照，用来让开盘时的趋势线和
 * 市场温度有叙事重量；不是被模拟过的隐藏月份，也不会改变现金。
 */
function seedPrehistory(state, rng) {
  const startYear = state.clock.year;
  const previousMonths = [5, 6, 7, 8, 9, 10, 11, 12];
  const previousYear = startYear - 1;
  for (const group of Object.values(state.world.groups)) {
    const current = group.history?.at(-1);
    if (!current) continue;
    const prior = previousMonths.map((month, index) => {
      const age = previousMonths.length - index;
      const factor = 0.955 + (index / previousMonths.length) * 0.035 + rng.range(-0.006, 0.003);
      return {
        tick: -age * 30,
        year: previousYear,
        month,
        valuation: roundTo(Math.max(0, current.valuation * factor), 2),
        netWorth: roundTo(Math.max(0, current.valuation * factor), 2),
        cash: roundTo(Math.max(0, (group.cash ?? 0) * (0.92 + index * 0.01)), 2),
        debt: group.debt ?? 0,
        revenue: roundTo((group.monthly?.revenue ?? 0) * (0.9 + index * 0.014), 2),
        profit: roundTo((group.monthly?.profit ?? 0) * (0.8 + index * 0.03), 2),
        margin: group.monthly?.margin ?? 0,
        synthetic: true,
      };
    });
    group.history = [...prior, current];
    group.stockChange = prior.at(-1)?.valuation > 0
      ? current.valuation / prior.at(-1).valuation - 1
      : 0;
  }

  const netWorthIndex = state.world.indices.netWorth.at(-1);
  if (netWorthIndex) {
    const prior = previousMonths.map((month, index) => {
      const factor = 0.93 + (index / previousMonths.length) * 0.06 + rng.range(-0.008, 0.008);
      return {
        tick: -(previousMonths.length - index) * 30,
        year: previousYear,
        month,
        player: roundTo(netWorthIndex.player * factor, 2),
        global: roundTo(netWorthIndex.global * factor, 2),
        synthetic: true,
      };
    });
    state.world.indices.netWorth = [...prior, netWorthIndex];
  }
  const marketIndex = state.world.indices.market.at(-1);
  if (marketIndex) {
    const prior = previousMonths.map((month, index) => ({
      tick: -(previousMonths.length - index) * 30,
      year: previousYear,
      month,
      value: roundTo(1000 * (0.91 + (index / previousMonths.length) * 0.08 + rng.range(-0.01, 0.01)), 2),
      synthetic: true,
    }));
    state.world.indices.market = [...prior, marketIndex];
  }

  for (const market of Object.values(state.world.markets)) {
    const current = market.history?.at(-1);
    if (!current) continue;
    const prior = previousMonths.map((month, index) => {
      const priceFactor = 0.972 + (index / previousMonths.length) * 0.022 + rng.range(-0.005, 0.002);
      return {
        tick: -(previousMonths.length - index) * 30,
        year: previousYear,
        month,
        priceIndex: roundTo(current.priceIndex * priceFactor, 2),
        demand: roundTo(current.demand * (0.94 + index * 0.008), 2),
        supply: roundTo(current.supply * (0.95 + index * 0.007), 2),
        sold: roundTo(current.sold * (0.93 + index * 0.009), 2),
        shortfall: roundTo(current.shortfall * (0.9 + index * 0.012), 2),
        synthetic: true,
      };
    });
    market.history = [...prior, current];
  }
}

function initializeIndices(state) {
  state.world.indices.netWorth = state.world.indices.netWorth ?? [];
  const playerGroup = state.world.groups[state.player?.groupId];
  const groups = Object.values(state.world.groups).filter((group) => group.status === 'active');
  const globalValuation = groups.reduce((total, group) => total + group.valuation, 0);
  state.world.indices.netWorth = [
    {
      tick: 0,
      year: state.clock.year,
      month: state.clock.month,
      player: roundTo(playerGroup?.valuation ?? 0, 2),
      global: roundTo(globalValuation, 2),
    },
  ];
  state.world.macro.demandModifier = 1;
  state.world.macro.sentiment = state.world.macro.sentiment ?? 50;
  state.world.macro.cycle = 'steady';
  state.world.macro.creditStress = state.world.macro.creditStress ?? 0.16;
  state.world.macro.marketCap = roundTo(globalValuation, 2);
  state.world.macro.globalMargin = roundTo(
    groups.reduce((total, group) => total + (group.monthly?.profit ?? 0), 0) /
      Math.max(1, groups.reduce((total, group) => total + (group.monthly?.revenue ?? 0), 0)),
    4,
  );
}

/**
 * 生成新世界后的基准快照：不推进时间、不移动现金，只建立 UI 可读的
 * 初始市场、估值、目标与指数。
 */
/**
 * 开盘并购市场：给玩家和 AI 一些立即可洽谈的资产，而不是必须等待
 * 若干个月后的随机事件。待售资产会被 AI 集团视作正常机会。
 */
function createInitialListings(state, rng) {
  if (state.world.initialListingsCreated) return;
  state.world.initialListingsCreated = true;
  const candidates = Object.values(state.world.companies)
    .filter((company) => company.status === 'active' && !company.isPlayerOwned)
    .sort((a, b) => a.valuation - b.valuation);
  if (!candidates.length) return;
  const selected = new Map();
  for (const company of candidates.slice(0, 3)) selected.set(company.id, company);
  const aspiring = rng.shuffle(candidates.filter((company) => !selected.has(company.id))).slice(0, 3);
  for (const company of aspiring) selected.set(company.id, company);
  let count = 0;
  for (const company of selected.values()) {
    if (company.forSale) continue;
    company.forSale = true;
    company.askingPrice = roundTo(company.valuation * rng.range(1.08, 1.18), 2);
    company.forSaleSinceTick = 0;
    count += 1;
  }
  if (!count) return;
  pushEvent(state, {
    type: 'acquisition',
    severity: 'neutral',
    headline: '开盘资产市场出现待售企业',
    body: `数家集团正在评估出售非核心资产，市场上有 ${count} 家企业进入洽谈名单。部分标的规模较小，适合作为家族集团的第一笔外部增长；更大的标的则需要更充足的现金与整合能力。`,
    tags: ['并购', '资产出售', '开局机会'],
  });
}

export function primeEconomy(state, { rng } = {}) {
  initializePhaseTwo(state);
  ensureBoards(state);
  ensureManagers(state);
  ensureMarkets(state);
  if (ruleEnabled(state, 'futures')) ensureFuturesMarket(state);
  updateBondMarketMonth(state);
  runPrimeMarketCycle(state);
  if (ruleEnabled(state, 'futures')) updateFuturesMarket(state, { prime: true });
  settleGroupFinances(state, { prime: true });
  updateInfluenceMonth(state);
  updatePlayerObjectives(state);
  updatePlayerObjectiveVisuals(state);
  initializeIndices(state);
  refreshCreditRatings(state);
  updateBankingAggregates(state);
  const historyRng = rng ?? new RNG(`${state.config.basic.seed}:history`);
  seedPrehistory(state, historyRng);
  createInitialListings(state, historyRng);
  return state;
}

/**
 * 推进一个完整经济月份。必须在日期进入新月份的月初由引擎调用。
 */
export function runEconomyMonth(state, { rng } = {}) {
  if (!rng) throw new Error('runEconomyMonth requires rng');
  serviceBankLoansMonth(state);
  ensureManagers(state);
  beginFiscalMonth(state);
  beginTradeMonth(state);
  updateRegionsMonth(state, rng);
  updateLaborMarketMonth(state, rng);
  updateConsumerMonth(state);
  updateMacroMonth(state, rng);
  updateBondMarketMonth(state);
  updateBondHoldingsMonth(state);
  updateSupplyChainMonth(state);
  const marketResult = runMarketCycle(state, { prime: false });
  let futuresResult = { closed: [] };
  if (ruleEnabled(state, 'futures')) {
    updateFuturesMarket(state, { prime: false });
    futuresResult = updateFuturesPositions(state);
  }
  const workforceResult = updateCompanyWorkforceMonth(state, rng);
  processAgreementsMonth(state);
  for (const forced of futuresResult.closed) {
    pushEvent(state, {
      type: 'market',
      severity: 'negative',
      headline: `保证金不足：${forced.contractName}${forced.direction === 'long' ? '多头' : '空头'}被强制平仓`,
      body: `市场反向波动导致保证金覆盖率低于安全线。该头寸按盯市价值结算，剩余资金已退回集团现金。`,
      tags: ['商品期货', '强制平仓', forced.contractName],
      groupIds: [state.player?.groupId].filter(Boolean),
    });
  }
  settleGroupFinances(state, { prime: false });
  finalizeTradeMonth(state);
  finalizeFiscalMonth(state);
  refreshCreditRatings(state);
  updateBankingAggregates(state);
  updateInfluenceMonth(state);
  updatePlayerObjectives(state);
  updatePlayerObjectiveVisuals(state);
  state.world.lastEconomyTick = state.clock.tick;
  return { ...marketResult, workforceResult };
}
