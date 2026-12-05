/**
 * 商品期货（第一阶段简化版）。
 * ------------------------------------------------------------------
 * 三种合约分别追踪能源、谷物与金属产业的市场价格指数。
 * 玩家支付保证金建立多/空头寸；头寸按月度指数变化盯市。
 * 保证金不足以覆盖潜在损失时会被强制平仓。
 * 这是统一金融接口上的第一个衍生品模块，后续可扩展期限、基差与套保。
 */
import { INDUSTRIES } from '../data/industries.js';
import { clamp, roundTo } from '../core/format.js';

export const MARGIN_RATE = 0.2;
export const TRADE_FEE_RATE = 0.001;
export const MIN_MARGIN_RATIO = 0.2;
export const FUTURES_NOTIONALS = [5, 10, 20, 50];

export const FUTURES_CONTRACTS = Object.freeze([
  {
    id: 'energy',
    name: '能源期货',
    code: 'EN-F',
    color: '#b97934',
    icon: 'bolt',
    components: ['energy'],
    description: '以能源产业价格指数为标的，受地缘、产能与冬季需求影响。',
  },
  {
    id: 'grains',
    name: '谷物期货',
    code: 'GR-F',
    color: '#748f4e',
    icon: 'grain',
    components: ['agriculture', 'food'],
    description: '追踪粮食与食品加工的综合价格，天气、补贴和贸易壁垒是主要变量。',
  },
  {
    id: 'metals',
    name: '金属期货',
    code: 'MT-F',
    color: '#4d6c76',
    icon: 'pick',
    components: ['mining', 'advanced'],
    description: '以矿产与工业制成品综合指数为标的，与工业周期高度相关。',
  },
]);

export function ensureFuturesMarket(state) {
  if (!state.world.futures) state.world.futures = {};
  for (const definition of FUTURES_CONTRACTS) {
    if (!state.world.futures[definition.id]) {
      state.world.futures[definition.id] = {
        id: definition.id,
        index: 100,
        previousIndex: 100,
        change: 0,
        history: [],
        lastUpdatedTick: 0,
      };
    }
  }
  return state.world.futures;
}

function contractIndexFromMarkets(state, components) {
  const markets = Object.values(state.world.markets).filter((market) => components.includes(market.industryId));
  if (!markets.length) return 100;
  return markets.reduce((total, market) => total + market.priceIndex, 0) / markets.length;
}

function historicalContractIndex(state, components, index, contract) {
  const markets = Object.values(state.world.markets).filter((market) => components.includes(market.industryId));
  if (!markets.length) return [];
  const length = Math.min(...markets.map((market) => market.history?.length ?? 0));
  return Array.from({ length }, (_, offset) => {
    const points = markets.map((market) => market.history[market.history.length - length + offset]);
    const value = points.reduce((total, point) => total + point.priceIndex, 0) / points.length;
    const anchor = points[points.length - 1];
    return {
      tick: anchor.tick,
      year: anchor.year,
      month: anchor.month,
      index: roundTo(value, 2),
      synthetic: true,
    };
  });
}

export function updateFuturesMarket(state, { prime = false } = {}) {
  ensureFuturesMarket(state);
  const result = {};
  for (const definition of FUTURES_CONTRACTS) {
    const contract = state.world.futures[definition.id];
    const previous = contract.index ?? 100;
    const next = contractIndexFromMarkets(state, definition.components);
    contract.previousIndex = previous;
    contract.index = roundTo(next, 2);
    contract.change = previous > 0 ? roundTo(contract.index / previous - 1, 4) : 0;
    contract.lastUpdatedTick = state.clock.tick;
    contract.history = prime || contract.history.length === 0
      ? historicalContractIndex(state, definition.components, contract.index, contract)
      : [
          ...contract.history,
          {
            tick: state.clock.tick,
            year: state.clock.year,
            month: state.clock.month,
            index: contract.index,
          },
        ].slice(-36);
    result[definition.id] = contract;
  }
  return result;
}

export function positionValue(position, contract) {
  const direction = position.direction === 'short' ? -1 : 1;
  const entry = position.entryIndex || 100;
  const pnl = position.notional * (contract.index / entry - 1) * direction;
  return {
    pnl: roundTo(pnl, 3),
    value: roundTo(Math.max(0, position.margin + pnl), 3),
    index: contract.index,
  };
}

export function futuresPortfolioValue(state) {
  const positions = state.player?.holdings?.futures ?? [];
  if (!positions.length) return 0;
  return roundTo(
    positions.reduce((total, position) => {
      const contract = state.world.futures?.[position.contractId];
      if (!contract) return total + (position.margin ?? 0);
      return total + positionValue(position, contract).value;
    }, 0),
    2,
  );
}

export function updateFuturesPositions(state) {
  const positions = state.player?.holdings?.futures ?? [];
  if (!positions.length) return { closed: [] };
  const closed = [];
  for (const position of [...positions]) {
    const contract = state.world.futures?.[position.contractId];
    if (!contract) continue;
    const value = positionValue(position, contract);
    position.currentIndex = value.index;
    position.unrealizedPnl = value.pnl;
    position.currentValue = value.value;
    position.lastMarkTick = state.clock.tick;
    const group = state.world.groups[state.player.groupId];
    if (value.value <= position.margin * MIN_MARGIN_RATIO) {
      group.cash = roundTo((group.cash ?? 0) + value.value, 2);
      state.player.holdings.futures = state.player.holdings.futures.filter((item) => item.id !== position.id);
      closed.push(position);
      state.world.pendingMarketEvents = state.world.pendingMarketEvents ?? [];
      state.world.pendingMarketEvents.push({
        type: 'futures',
        headline: `保证金不足，${position.contractName}被强制平仓`,
        body: `市场反向波动使保证金覆盖率跌破 20%。剩余保证金 ${value.value.toFixed(2)}M¤ 已退回集团现金。`,
      });
    }
  }
  return { closed };
}

export function futuresContractSummary(state) {
  ensureFuturesMarket(state);
  return FUTURES_CONTRACTS.map((definition) => {
    const contract = state.world.futures[definition.id];
    const components = INDUSTRIES.filter((industry) => definition.components.includes(industry.id));
    return {
      ...definition,
      contract,
      components: components.map((industry) => industry.shortName),
      positions: (state.player?.holdings?.futures ?? []).filter(
        (position) => position.contractId === definition.id,
      ),
    };
  });
}

export function openPosition(state, { contractId, direction, notional }) {
  const definition = FUTURES_CONTRACTS.find((contract) => contract.id === contractId);
  const contract = state.world.futures?.[contractId];
  const group = state.world.groups[state.player?.groupId];
  if (!definition || !contract || !group) return { ok: false, message: '找不到期货合约。' };
  if (!['long', 'short'].includes(direction)) return { ok: false, message: '交易方向无效。' };
  const numericNotional = Number(notional);
  if (!FUTURES_NOTIONALS.includes(numericNotional)) return { ok: false, message: '合约名义金额不在允许范围内。' };
  const margin = roundTo(numericNotional * MARGIN_RATE, 2);
  const fee = roundTo(numericNotional * TRADE_FEE_RATE, 2);
  if (group.cash < margin + fee) {
    return {
      ok: false,
      message: `保证金与手续费合计需要 ${(margin + fee).toFixed(2)}M¤，现金不足。`,
    };
  }
  group.cash = roundTo(group.cash - margin - fee, 2);
  const position = {
    id: `futures-${state.clock.tick}-${(state.player.holdings.futures.length + 1)}`,
    contractId,
    contractName: definition.name,
    direction,
    notional: numericNotional,
    margin,
    entryIndex: contract.index,
    currentIndex: contract.index,
    unrealizedPnl: 0,
    currentValue: margin,
    openedTick: state.clock.tick,
    openedYear: state.clock.year,
    openedMonth: state.clock.month,
  };
  state.player.holdings.futures.push(position);
  return { ok: true, position, margin, fee };
}

export function closePosition(state, { positionId }) {
  const position = (state.player?.holdings?.futures ?? []).find((item) => item.id === positionId);
  if (!position) return { ok: false, message: '找不到这个期货头寸。' };
  const contract = state.world.futures?.[position.contractId];
  const group = state.world.groups[state.player.groupId];
  if (!contract || !group) return { ok: false, message: '合约数据不可用。' };
  const value = positionValue(position, contract);
  group.cash = roundTo((group.cash ?? 0) + value.value, 2);
  state.player.holdings.futures = state.player.holdings.futures.filter((item) => item.id !== position.id);
  return { ok: true, value: value.value, pnl: value.pnl, position };
}

export function summarizePosition(state, position) {
  const contract = state.world.futures?.[position.contractId];
  if (!contract) return { ...position, currentValue: position.margin, unrealizedPnl: 0 };
  return { ...position, ...positionValue(position, contract) };
}

export function futuresExposure(state) {
  const positions = state.player?.holdings?.futures ?? [];
  return {
    count: positions.length,
    margin: roundTo(positions.reduce((total, position) => total + (position.margin ?? 0), 0), 2),
    value: futuresPortfolioValue(state),
    unrealized: roundTo(
      positions.reduce((total, position) => total + (position.unrealizedPnl ?? 0), 0),
      2,
    ),
  };
}
