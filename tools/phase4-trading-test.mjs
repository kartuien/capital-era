/**
 * 纯炒股模式测试：投资公司股权交易、价格历史、物业与存档。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { actionBuyProperty, actionSellProperty } from '../src/sim/actions.js';
import {
  buyStock,
  configureTradingMode,
  ensureTradingState,
  sellStock,
  stockQuote,
  tradingPortfolio,
  tradingValueForGroup,
} from '../src/sim/trading.js';
import { exportSaveJson, importSaveJson } from '../src/sim/save.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const config = createDefaultConfig({ presetId: 'standard', seed: 'TRADING-MODE-TEST', tradingMode: true });
const state = generateWorld(config);
configureTradingMode(state);
const group = state.world.groups[state.player.groupId];
group.cash = 100;
const company = Object.values(state.world.companies).find((item) => item.status === 'active');
const quote = stockQuote(state, company);
check(state.config.basic.tradingMode === true, 'trading mode must be enabled');
check(state.player.tradingMode === true, 'player must be an investment company');
check(state.config.rules.extended.stockMarket === true, 'trading mode must enable stock market');
check(state.config.rules.extended.realEstate === true, 'trading mode must enable real estate');
check(Number.isFinite(quote?.price) && quote.price > 0, 'stock quote must be derived from valuation');
check(quote.price === Math.round(company.valuation / 100 * 1000) / 1000, '1% stock unit price must equal valuation / 100');

const cashBefore = group.cash;
const buy = buyStock(state, company.id, 3);
check(buy.ok, `buy should succeed: ${buy.message}`);
check(group.cash < cashBefore, 'buying stock must reduce cash');
check(state.player.trading.positions[company.id]?.units === 3, 'stock position must be recorded');
check(tradingValueForGroup(state, group.id) > 0, 'trading position must count as group asset');
const portfolio = tradingPortfolio(state);
check(portfolio.positions.length === 1, 'portfolio should include the position');
check(portfolio.unrealizedPnl <= 0, 'buying should immediately show spread/fee cost');

const sell = sellStock(state, company.id, 1);
check(sell.ok, `sell should succeed: ${sell.message}`);
check(state.player.trading.positions[company.id]?.units === 2, 'partial sell must reduce units');
check(state.player.trading.realizedPnl !== 0, 'partial sell must realize P&L');

const engine = createEngine(state);
engine.advanceDays(90);
const updated = stockQuote(state, company);
check(updated.history.length >= 2, 'stock quote must have a price history');
check(updated.price > 0, 'stock price must remain positive');

const property = actionBuyProperty(state, { regionId: 'zhuzhu-greenfield', amount: 8 });
check(property.ok, `property purchase should succeed: ${property.message}`);
check((state.player.holdings.realEstate ?? []).length >= 1, 'property holding must be recorded');
const propertyHolding = state.player.holdings.realEstate.at(-1);
const soldProperty = actionSellProperty(state, { holdingId: propertyHolding.id });
check(soldProperty.ok, `property sale should succeed: ${soldProperty.message}`);

const json = exportSaveJson(state);
const loaded = importSaveJson(json);
check(loaded.ok, 'trading save JSON should import');
check(loaded.state.config.basic.tradingMode === true, 'trading mode must survive save/import');
check(Boolean(loaded.state.player.trading?.positions), 'stock positions must survive save/import');

const regular = generateWorld(createDefaultConfig({ presetId: 'standard', seed: 'TRADING-NORMAL' }));
const regularBuy = buyStock(regular, Object.keys(regular.world.companies)[0], 1);
check(regularBuy.ok === false, 'stock trading must be unavailable outside trading mode');

console.log(JSON.stringify({
  summary: {
    failures: failures.length,
    quote: quote.price,
    positionUnits: state.player.trading.positions[company.id]?.units ?? 0,
    realizedPnl: state.player.trading.realizedPnl,
    history: updated.history.length,
    propertyCount: state.player.holdings.realEstate.length,
    saveLoaded: loaded.ok,
  },
  failures,
}, null, 2));
if (failures.length) process.exit(1);
