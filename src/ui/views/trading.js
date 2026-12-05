/**
 * 纯炒股模式：投资公司交易台。
 * 玩家不经营工厂，只买卖上市公司股权单位与收益型物业。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../../data/industries.js';
import { REGIONS, REGION_BY_ID } from '../../data/regions.js';
import { productForCompany } from '../../data/products.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { playerSnapshot } from '../../sim/selectors.js';
import { ensureTradingState, stockQuote, tradingPortfolio } from '../../sim/trading.js';
import { emptyState, icon, miniSparkline, pill, progress } from '../components.js';

function tradingTabs(active) {
  return [
    ['stocks', '股票市场', 'markets'],
    ['properties', '物业交易', 'land'],
    ['positions', '我的持仓', 'vault'],
    ['trades', '交易记录', 'ledger'],
  ].map(([id, label, iconName]) => `<button class="view-tab ${active === id ? 'is-active' : ''}" data-action="trading-tab" data-tab="${id}">${icon(iconName, { size: 14 })} ${label}</button>`).join('');
}

function propertyValue(player) {
  return (player.holdings?.realEstate ?? []).reduce((total, item) => total + (item.currentValue ?? 0), 0);
}

function quoteCell(quote) {
  if (!quote) return '';
  const tone = quote.change > 0 ? 'positive' : quote.change < 0 ? 'negative' : '';
  return `<div class="trading-quote"><strong>${formatMoney(quote.price, { decimals: 2 })}</strong><span class="${tone}">${quote.change > 0 ? '+' : ''}${formatPercent(quote.change, 2)}</span></div>`;
}

function stockRow(state, company, portfolio) {
  const country = COUNTRY_BY_ID[company.countryId];
  const industry = INDUSTRY_BY_ID[company.industryId];
  const product = productForCompany(company);
  const quote = stockQuote(state, company);
  const position = portfolio.positions.find((item) => item.companyId === company.id);
  return `<tr>
    <td><button class="trading-company" data-action="open-company" data-company-id="${company.id}"><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(product?.name ?? industry?.shortName ?? '')} · ${escapeHtml(country?.shortName ?? '')}</small></button></td>
    <td><span class="industry-text" style="--industry-color:${industry?.color}">${escapeHtml(industry?.shortName ?? '')}</span></td>
    <td class="num">${formatMoney(company.valuation)}</td>
    <td class="num">${quoteCell(quote)}</td>
    <td class="num">${position ? `${position.units}%` : '—'}</td>
    <td class="stock-spark">${miniSparkline((quote?.history ?? []).map((point) => ({ y: point.price })), { width: 76, height: 24, color: quote?.change >= 0 ? '#4d8067' : '#a94e39' })}</td>
    <td class="num">${position ? `<span class="${position.unrealizedPnl >= 0 ? 'positive' : 'negative'}">${position.unrealizedPnl >= 0 ? '+' : ''}${formatMoney(position.unrealizedPnl)}</span>` : '—'}</td>
    <td><div class="trading-row-actions"><button class="button button--small button--primary" data-action="open-stock-trade" data-company-id="${company.id}" data-side="buy">买入</button>${position ? `<button class="button button--small button--outline" data-action="open-stock-trade" data-company-id="${company.id}" data-side="sell">卖出</button>` : ''}</div></td>
  </tr>`;
}

function renderStocks(state, player, ui) {
  ensureTradingState(state);
  const portfolio = tradingPortfolio(state);
  const query = String(ui.tradingQuery ?? '').trim().toLowerCase();
  const country = ui.tradingCountry ?? 'all';
  const industry = ui.tradingIndustry ?? 'all';
  const sort = ui.tradingSort ?? 'valuation';
  let companies = Object.values(state.world.companies).filter((company) => company.status === 'active');
  companies = companies
    .filter((company) => country === 'all' || company.countryId === country)
    .filter((company) => industry === 'all' || company.industryId === industry)
    .filter((company) => !query || `${company.name} ${productForCompany(company)?.name ?? ''} ${COUNTRY_BY_ID[company.countryId]?.shortName ?? ''}`.toLowerCase().includes(query));
  if (sort === 'price') companies.sort((a, b) => (stockQuote(state, b)?.price ?? 0) - (stockQuote(state, a)?.price ?? 0));
  else if (sort === 'change') companies.sort((a, b) => (stockQuote(state, b)?.change ?? 0) - (stockQuote(state, a)?.change ?? 0));
  else if (sort === 'position') companies.sort((a, b) => (portfolio.positions.find((p) => p.companyId === b.id)?.units ?? 0) - (portfolio.positions.find((p) => p.companyId === a.id)?.units ?? 0));
  else companies.sort((a, b) => (b.valuation ?? 0) - (a.valuation ?? 0));
  const countryOptions = COUNTRIES.map((item) => `<option value="${item.id}" ${country === item.id ? 'selected' : ''}>${escapeHtml(item.shortName)}</option>`).join('');
  const industryOptions = INDUSTRIES.map((item) => `<option value="${item.id}" ${industry === item.id ? 'selected' : ''}>${escapeHtml(item.shortName)}</option>`).join('');
  return `<section class="panel trading-market-panel">
    <div class="panel-head"><div><span class="eyebrow">EQUITY MARKET · ${companies.length} QUOTES</span><h2>股票/股权交易</h2></div><span class="panel-head__meta">1% 股权单位 · 不取得控制权</span></div>
    <div class="trading-filterbar">
      <label class="filter-search">${icon('search', { size: 14 })}<input class="input input--search" type="search" placeholder="搜索企业、产品或国家" value="${escapeHtml(ui.tradingQuery ?? '')}" data-trading-query></label>
      <select class="select select--compact" data-trading-country><option value="all">全部国家</option>${countryOptions}</select>
      <select class="select select--compact" data-trading-industry><option value="all">全部产业</option>${industryOptions}</select>
      <select class="select select--compact" data-trading-sort><option value="valuation" ${sort === 'valuation' ? 'selected' : ''}>按市值</option><option value="price" ${sort === 'price' ? 'selected' : ''}>按股价</option><option value="change" ${sort === 'change' ? 'selected' : ''}>按涨跌</option><option value="position" ${sort === 'position' ? 'selected' : ''}>按持仓</option></select>
    </div>
    <div class="table-wrap trading-table-wrap"><table class="data-table trading-table"><thead><tr><th>公司</th><th>产业</th><th class="num">市值</th><th class="num">1% 报价</th><th class="num">持仓</th><th>走势</th><th class="num">浮动盈亏</th><th></th></tr></thead><tbody>${companies.length ? companies.slice(0, 80).map((company) => stockRow(state, company, portfolio)).join('') : `<tr><td colspan="8">${emptyState('没有符合条件的企业', '调整搜索或筛选条件。', 'search')}</td></tr>`}</tbody></table></div>
  </section>`;
}

function renderPositions(state, player) {
  const portfolio = tradingPortfolio(state);
  if (!portfolio.positions.length) return `<section class="panel">${emptyState('还没有股票持仓', '在股票市场买入 1% 股权单位，开始用价格波动赚钱。', 'markets')}</section>`;
  return `<section class="panel"><div class="panel-head"><div><span class="eyebrow">PORTFOLIO · MARK TO MARKET</span><h2>我的持仓</h2></div><span class="panel-head__meta">浮动盈亏 <strong class="${portfolio.unrealizedPnl >= 0 ? 'positive' : 'negative'}">${portfolio.unrealizedPnl >= 0 ? '+' : ''}${formatMoney(portfolio.unrealizedPnl)}</strong></span></div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>公司</th><th class="num">持仓</th><th class="num">成本</th><th class="num">市值</th><th class="num">浮动盈亏</th><th class="num">收益率</th><th></th></tr></thead><tbody>${portfolio.positions.map((position) => `<tr><td><button class="trading-company" data-action="open-company" data-company-id="${position.companyId}"><strong>${escapeHtml(position.company?.name ?? position.companyId)}</strong><small>${escapeHtml(COUNTRY_BY_ID[position.company?.countryId]?.shortName ?? '')}</small></button></td><td class="num">${position.units}%</td><td class="num">${formatMoney(position.costBasis)}</td><td class="num">${formatMoney(position.marketValue)}</td><td class="num ${position.unrealizedPnl >= 0 ? 'positive' : 'negative'}">${position.unrealizedPnl >= 0 ? '+' : ''}${formatMoney(position.unrealizedPnl)}</td><td class="num ${position.pnlRate >= 0 ? 'positive' : 'negative'}">${formatPercent(position.pnlRate, 1)}</td><td><button class="button button--small button--outline" data-action="open-stock-trade" data-company-id="${position.companyId}" data-side="sell">卖出</button></td></tr>`).join('')}</tbody></table></div></section>`;
}

function renderProperties(state) {
  const holdings = state.player.holdings?.realEstate ?? [];
  const regions = REGIONS.map((region) => state.world.regions[region.id]).filter(Boolean).sort((a, b) => (b.propertyIndex ?? 0) - (a.propertyIndex ?? 0));
  return `<div class="trading-property-grid">
    <section class="panel"><div class="panel-head"><div><span class="eyebrow">REAL ASSETS · INCOME PROPERTY</span><h2>物业市场</h2></div><span class="panel-head__meta">租金 + 升值</span></div><div class="property-market-grid">${regions.map((region) => `<button class="property-region" data-action="open-buy-property" data-region-id="${region.id}"><span class="eyebrow">${escapeHtml(REGION_BY_ID[region.id]?.name ?? region.id)}</span><strong>${formatNumber(region.propertyIndex ?? 0, 1)}</strong><small>地产指数 · 可买入收益型物业</small></button>`).join('')}</div></section>
    <section class="panel"><div class="panel-head"><div><span class="eyebrow">YOUR PROPERTY BOOK</span><h2>物业持仓</h2></div><span class="panel-head__meta">${formatMoney(propertyValue(state.player))}</span></div>${holdings.length ? `<div class="trading-property-list">${holdings.map((holding) => { const region = REGION_BY_ID[holding.regionId]; return `<div><span><strong>${escapeHtml(region?.name ?? holding.regionId)}</strong><small>购入 ${formatMoney(holding.purchasePrice)} · 月租 ${formatMoney(holding.monthlyIncome ?? 0)} · 当前 ${formatMoney(holding.currentValue)}</small></span><button class="button button--small button--outline" data-action="sell-property" data-holding-id="${holding.id}">卖出</button></div>`; }).join('')}</div>` : emptyState('还没有物业', '在左侧市场买入物业，收租并在价格上涨后卖出。', 'land')}</section>
  </div>`;
}

function renderTrades(player) {
  const trades = player.trading?.trades ?? [];
  if (!trades.length) return `<section class="panel">${emptyState('还没有交易记录', '股票买卖完成后，成交、手续费与已实现盈亏会记录在这里。', 'ledger')}</section>`;
  return `<section class="panel"><div class="panel-head"><div><span class="eyebrow">TRADE BLOTTER</span><h2>交易记录</h2></div><span class="panel-head__meta">${trades.length} 笔</span></div><div class="table-wrap"><table class="data-table"><thead><tr><th>时间</th><th>方向</th><th>公司</th><th class="num">单位</th><th class="num">成交价</th><th class="num">手续费</th><th class="num">盈亏</th></tr></thead><tbody>${trades.slice(0, 60).map((trade) => `<tr><td>${trade.year} 年</td><td>${trade.side === 'buy' ? '<span class="positive">买入</span>' : '<span class="negative">卖出</span>'}</td><td>${escapeHtml(trade.companyName)}</td><td class="num">${trade.units}%</td><td class="num">${formatMoney(trade.price, { decimals: 2 })}</td><td class="num">${formatMoney(trade.fee)}</td><td class="num ${trade.pnl > 0 ? 'positive' : trade.pnl < 0 ? 'negative' : ''}">${trade.pnl != null ? `${trade.pnl >= 0 ? '+' : ''}${formatMoney(trade.pnl)}` : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
}

export function renderTrading(state, ui = {}) {
  const player = playerSnapshot(state);
  if (!player) return emptyState('投资公司数据缺失', '请重新创建世界。', 'alert');
  ensureTradingState(state);
  const portfolio = tradingPortfolio(state);
  const tab = ['stocks', 'properties', 'positions', 'trades'].includes(ui.tradingTab) ? ui.tradingTab : 'stocks';
  const group = player.group;
  return `<div class="view view--trading">
    <header class="page-head"><div><span class="eyebrow">INVESTMENT COMPANY DESK · ${formatNumber(Object.keys(state.world.companies).length, 0)} LISTED COMPANIES</span><h1>炒股终端</h1><p>${escapeHtml(group.name)} 不经营工厂，只经营资本。买入 1% 股权单位，等待企业估值上涨或下跌，在价格里赚差价；物业则提供租金与另一条周期。</p></div><div class="page-head__meta"><span class="page-stat"><small>可用现金</small><strong>${formatMoney(player.cash)}</strong></span><span class="page-stat"><small>股票市值</small><strong>${formatMoney(portfolio.marketValue)}</strong></span></div></header>
    <div class="trading-kpis">
      <div><span>投资组合市值</span><strong>${formatMoney(portfolio.marketValue)}</strong><small>${portfolio.positions.length} 个股票仓位</small></div>
      <div><span>浮动盈亏</span><strong class="${portfolio.unrealizedPnl >= 0 ? 'positive' : 'negative'}">${portfolio.unrealizedPnl >= 0 ? '+' : ''}${formatMoney(portfolio.unrealizedPnl)}</strong><small>成本 ${formatMoney(portfolio.costBasis)}</small></div>
      <div><span>已实现盈亏</span><strong class="${portfolio.realizedPnl >= 0 ? 'positive' : 'negative'}">${portfolio.realizedPnl >= 0 ? '+' : ''}${formatMoney(portfolio.realizedPnl)}</strong><small>手续费 ${formatMoney(portfolio.totalFees)}</small></div>
      <div><span>物业资产</span><strong>${formatMoney(propertyValue(state.player))}</strong><small>${(state.player.holdings?.realEstate ?? []).length} 项物业</small></div>
    </div>
    <div class="view-tabs trading-tabs">${tradingTabs(tab)}</div>
    ${tab === 'stocks' ? renderStocks(state, player, ui) : ''}
    ${tab === 'properties' ? renderProperties(state) : ''}
    ${tab === 'positions' ? renderPositions(state, player) : ''}
    ${tab === 'trades' ? renderTrades(player) : ''}
    <div class="trading-footnote">${icon('info', { size: 13 })} 股票仓位是财务持仓，不改变企业控制权、董事会或经营。价格按企业估值折算为 1% 股权单位，买卖有 0.4% 点差与 0.3% 手续费。</div>
  </div>`;
}
