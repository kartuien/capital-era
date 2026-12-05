/**
 * 纯炒股模式：把企业估值拆成可交易的“1% 股权单位”，
 * 玩家以投资公司身份买卖股票、持有物业，不取得经营控制权。
 */
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export const STOCK_TRADE_CONFIG = Object.freeze({
  minUnits: 1,
  maxUnitsPerTrade: 10,
  maxPositionUnits: 10,
  feeRate: 0.003,
  spread: 0.004,
  historyLimit: 36,
});

export function ensureTradingState(state) {
  if (!state?.player) return null;
  state.world.stockMarket = state.world.stockMarket ?? {
    prices: {},
    history: {},
    lastUpdatedTick: 0,
  };
  state.world.stockMarket.prices = state.world.stockMarket.prices ?? {};
  state.world.stockMarket.history = state.world.stockMarket.history ?? {};
  state.player.trading = state.player.trading ?? {
    positions: {},
    realizedPnl: 0,
    trades: [],
    totalFees: 0,
    lastUpdatedTick: 0,
  };
  state.player.trading.positions = state.player.trading.positions ?? {};
  state.player.trading.trades = Array.isArray(state.player.trading.trades) ? state.player.trading.trades : [];
  for (const company of Object.values(state.world.companies ?? {})) {
    if (company.status !== 'active') continue;
    const existing = state.world.stockMarket.prices[company.id];
    const base = Math.max(0.2, (company.valuation ?? company.assets ?? 1) / 100);
    if (!existing) {
      state.world.stockMarket.prices[company.id] = {
        companyId: company.id,
        price: roundTo(base, 3),
        previousPrice: roundTo(base, 3),
        change: 0,
        marketCap: roundTo(company.valuation ?? 0, 2),
        updatedTick: state.clock.tick,
      };
      state.world.stockMarket.history[company.id] = [{ tick: state.clock.tick, price: roundTo(base, 3) }];
    }
  }
  return { stockMarket: state.world.stockMarket, trading: state.player.trading };
}

function stockRecord(state, company) {
  ensureTradingState(state);
  const record = state.world.stockMarket.prices[company.id];
  if (record) return record;
  const price = Math.max(0.2, (company.valuation ?? company.assets ?? 1) / 100);
  const fresh = {
    companyId: company.id,
    price: roundTo(price, 3),
    previousPrice: roundTo(price, 3),
    change: 0,
    marketCap: roundTo(company.valuation ?? 0, 2),
    updatedTick: state.clock.tick,
  };
  state.world.stockMarket.prices[company.id] = fresh;
  state.world.stockMarket.history[company.id] = [{ tick: state.clock.tick, price: fresh.price }];
  return fresh;
}

export function stockQuote(state, company) {
  if (!company) return null;
  const record = stockRecord(state, company);
  const price = record.price;
  return {
    companyId: company.id,
    price,
    ask: roundTo(price * (1 + STOCK_TRADE_CONFIG.spread), 3),
    bid: roundTo(price * (1 - STOCK_TRADE_CONFIG.spread), 3),
    previousPrice: record.previousPrice,
    change: record.change,
    marketCap: record.marketCap ?? company.valuation ?? 0,
    history: state.world.stockMarket?.history?.[company.id] ?? [],
    position: state.player.trading?.positions?.[company.id] ?? null,
  };
}

export function stockPositionUnits(state, companyId) {
  return state.player?.trading?.positions?.[companyId]?.units ?? 0;
}

function tradeCost(state, companyId, units, side) {
  const company = state.world.companies[companyId];
  const quote = stockQuote(state, company);
  if (!quote) return null;
  const price = side === 'buy' ? quote.ask : quote.bid;
  const gross = price * units;
  const fee = gross * STOCK_TRADE_CONFIG.feeRate;
  return { company, quote, price, gross: roundTo(gross, 2), fee: roundTo(fee, 2), total: roundTo(gross + fee, 2) };
}

function syncGroupPositionValue(state, group, cashDelta) {
  const previous = group.tradingValue ?? 0;
  const next = tradingValueForGroup(state, group.id);
  const delta = cashDelta + next - previous;
  group.tradingValue = next;
  group.assets = roundTo(Math.max(0, (group.assets ?? 0) + delta), 2);
  group.equity = roundTo((group.assets ?? 0) - (group.liabilities ?? 0), 2);
  group.valuation = roundTo(Math.max(0, (group.valuation ?? 0) + delta), 2);
}

export function buyStock(state, companyId, units = 1) {
  if (!state?.player || !state.config?.basic?.tradingMode) return { ok: false, message: '只有纯炒股模式可以交易股票。' };
  const group = state.world.groups[state.player.groupId];
  const numericUnits = Math.round(Number(units));
  if (!group) return { ok: false, message: '投资公司不存在。' };
  if (!Number.isFinite(numericUnits) || numericUnits < STOCK_TRADE_CONFIG.minUnits) {
    return { ok: false, message: '至少买入 1 个 1% 股权单位。' };
  }
  if (numericUnits > STOCK_TRADE_CONFIG.maxUnitsPerTrade) {
    return { ok: false, message: `单笔最多买入 ${STOCK_TRADE_CONFIG.maxUnitsPerTrade} 个股权单位。` };
  }
  const current = stockPositionUnits(state, companyId);
  if (current + numericUnits > STOCK_TRADE_CONFIG.maxPositionUnits) {
    return { ok: false, message: `单一公司最多持有 ${STOCK_TRADE_CONFIG.maxPositionUnits}% 的股票仓位。` };
  }
  const cost = tradeCost(state, companyId, numericUnits, 'buy');
  if (!cost) return { ok: false, message: '找不到股票报价。' };
  if (group.cash < cost.total) return { ok: false, message: `现金不足：买入需要 ${cost.total.toFixed(2)}M¤。` };
  group.cash = roundTo(group.cash - cost.total, 2);
  const positions = state.player.trading.positions;
  const existing = positions[companyId];
  positions[companyId] = {
    companyId,
    units: current + numericUnits,
    costBasis: roundTo((existing?.costBasis ?? 0) + cost.total, 2),
    acquiredTick: existing?.acquiredTick ?? state.clock.tick,
    lastTradeTick: state.clock.tick,
  };
  state.player.trading.totalFees = roundTo((state.player.trading.totalFees ?? 0) + cost.fee, 2);
  state.player.trading.trades.unshift({
    id: `trade-${state.clock.tick}-${state.player.trading.trades.length + 1}`,
    side: 'buy',
    companyId,
    companyName: cost.company.name,
    units: numericUnits,
    price: cost.price,
    gross: cost.gross,
    fee: cost.fee,
    tick: state.clock.tick,
    year: state.clock.year,
  });
  state.player.trading.trades = state.player.trading.trades.slice(0, 120);
  syncGroupPositionValue(state, group, -cost.total);
  pushEvent(state, {
    type: 'market',
    severity: 'neutral',
    headline: `${group.name}买入${cost.company.name} ${numericUnits}% 股权单位`,
    body: `以 ${cost.price.toFixed(2)}M¤/单位买入，成交 ${cost.gross.toFixed(2)}M¤，手续费 ${cost.fee.toFixed(2)}M¤。纯财务持仓，不取得控制权。`,
    tags: ['炒股', '股票交易', cost.company.name],
    groupIds: [group.id],
    companyIds: [companyId],
  });
  return { ok: true, message: `买入${cost.company.name} ${numericUnits}% 股权单位，成交 ${cost.gross.toFixed(2)}M¤。`, ...cost, units: numericUnits };
}

export function sellStock(state, companyId, units = 1) {
  if (!state?.player || !state.config?.basic?.tradingMode) return { ok: false, message: '只有纯炒股模式可以交易股票。' };
  const group = state.world.groups[state.player.groupId];
  const position = state.player.trading.positions[companyId];
  const numericUnits = Math.round(Number(units));
  if (!group || !position) return { ok: false, message: '你没有这家公司的股票仓位。' };
  if (!Number.isFinite(numericUnits) || numericUnits < 1) return { ok: false, message: '至少卖出 1 个股权单位。' };
  if (numericUnits > position.units) return { ok: false, message: '卖出数量超过持仓。' };
  const cost = tradeCost(state, companyId, numericUnits, 'sell');
  if (!cost) return { ok: false, message: '找不到股票报价。' };
  const costSlice = (position.costBasis * numericUnits) / position.units;
  const proceeds = roundTo(cost.gross - cost.fee, 2);
  const pnl = roundTo(proceeds - costSlice, 2);
  group.cash = roundTo(group.cash + proceeds, 2);
  position.units -= numericUnits;
  position.costBasis = roundTo(Math.max(0, position.costBasis - costSlice), 2);
  if (position.units <= 0) delete state.player.trading.positions[companyId];
  state.player.trading.realizedPnl = roundTo((state.player.trading.realizedPnl ?? 0) + pnl, 2);
  state.player.trading.totalFees = roundTo((state.player.trading.totalFees ?? 0) + cost.fee, 2);
  state.player.trading.trades.unshift({
    id: `trade-${state.clock.tick}-${state.player.trading.trades.length + 1}`,
    side: 'sell',
    companyId,
    companyName: cost.company.name,
    units: numericUnits,
    price: cost.price,
    gross: cost.gross,
    fee: cost.fee,
    pnl,
    tick: state.clock.tick,
    year: state.clock.year,
  });
  state.player.trading.trades = state.player.trading.trades.slice(0, 120);
  syncGroupPositionValue(state, group, proceeds);
  pushEvent(state, {
    type: 'market',
    severity: pnl >= 0 ? 'positive' : 'warning',
    headline: `${group.name}卖出${cost.company.name} ${numericUnits}% 股权单位`,
    body: `成交 ${cost.gross.toFixed(2)}M¤，手续费 ${cost.fee.toFixed(2)}M¤，已实现盈亏 ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}M¤。`,
    tags: ['炒股', '股票交易', pnl >= 0 ? '盈利' : '亏损'],
    groupIds: [group.id],
    companyIds: [companyId],
  });
  return { ok: true, message: `卖出 ${numericUnits}% ${cost.company.name}，回笼 ${proceeds.toFixed(2)}M¤，盈亏 ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}M¤。`, ...cost, pnl, proceeds, units: numericUnits };
}

export function runStockMarketMonth(state, rng) {
  if (!state?.player || !state.config?.basic?.tradingMode) return null;
  ensureTradingState(state);
  for (const company of Object.values(state.world.companies ?? {})) {
    if (company.status !== 'active') continue;
    const old = stockRecord(state, company);
    const base = Math.max(0.2, (company.valuation ?? company.assets ?? 1) / 100);
    const sentiment = (state.world.macro?.sentiment ?? 50) / 50;
    const noise = 1 + (rng.next() - 0.5) * 0.035 + (sentiment - 1) * 0.006;
    const price = roundTo(Math.max(0.2, base * noise), 3);
    const previous = old.price;
    state.world.stockMarket.prices[company.id] = {
      companyId: company.id,
      price,
      previousPrice: previous,
      change: previous > 0 ? roundTo(price / previous - 1, 4) : 0,
      marketCap: roundTo(company.valuation ?? 0, 2),
      updatedTick: state.clock.tick,
    };
    const history = state.world.stockMarket.history[company.id] ?? [];
    history.push({ tick: state.clock.tick, price });
    state.world.stockMarket.history[company.id] = history.slice(-STOCK_TRADE_CONFIG.historyLimit);
  }
  state.world.stockMarket.lastUpdatedTick = state.clock.tick;
  state.player.trading.lastUpdatedTick = state.clock.tick;
  return state.world.stockMarket;
}

export function tradingPortfolio(state) {
  ensureTradingState(state);
  const positions = Object.values(state.player.trading.positions ?? {}).map((position) => {
    const company = state.world.companies[position.companyId];
    const quote = company ? stockQuote(state, company) : null;
    const marketValue = quote ? roundTo(position.units * quote.price, 2) : 0;
    return {
      ...position,
      company,
      quote,
      marketValue,
      unrealizedPnl: roundTo(marketValue - position.costBasis, 2),
      pnlRate: position.costBasis > 0 ? marketValue / position.costBasis - 1 : 0,
    };
  });
  const marketValue = roundTo(positions.reduce((total, item) => total + item.marketValue, 0), 2);
  const costBasis = roundTo(positions.reduce((total, item) => total + item.costBasis, 0), 2);
  return {
    positions: positions.sort((a, b) => b.marketValue - a.marketValue),
    marketValue,
    costBasis,
    unrealizedPnl: roundTo(marketValue - costBasis, 2),
    realizedPnl: state.player.trading.realizedPnl ?? 0,
    totalFees: state.player.trading.totalFees ?? 0,
    trades: state.player.trading.trades ?? [],
  };
}

export function tradingValueForGroup(state, groupId) {
  if (!state.config?.basic?.tradingMode) return 0;
  if (groupId !== state.player?.groupId) return 0;
  return tradingPortfolio(state).marketValue;
}

export function configureTradingMode(state) {
  if (!state?.player) return state;
  state.config.basic.tradingMode = true;
  state.config.basic.minimalMode = false;
  state.config.rules.extended.stockMarket = true;
  state.config.rules.extended.realEstate = true;
  state.player.tradingMode = true;
  ensureTradingState(state);
  const group = state.world.groups[state.player.groupId];
  if (group) {
    group.styleId = 'investment';
    group.styleName = '投资公司';
    group.styleDescription = '不执著于经营一家企业，而是用资本在股票与物业之间寻找价格差。';
    group.goal = '把家族资本变成一台会自己寻找机会的投资机器';
  }
  return state;
}
