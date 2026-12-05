/**
 * 投资市场：股权、收购、新兴企业、债券与房地产。
 * 所有操作都连接现有 sim/actions.js 或金融模块。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../../data/industries.js';
import { ruleEnabled } from '../../data/settings.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent, formatSignedPercent } from '../../core/format.js';
import { activeCompanies, playerProperties, playerSnapshot } from '../../sim/selectors.js';
import { acquisitionFunding, listAcquisitionTargets, minorityStakePrice, maxBorrowing } from '../../sim/actions.js';
import { bondList } from '../../sim/bonds.js';
import { emptyState, icon, miniSparkline, pill } from '../components.js';
import { companyLogo } from '../branding.js';

const TABS = Object.freeze([
  ['stocks', '股票市场', 'markets'],
  ['acquisitions', '企业收购', 'merge'],
  ['startups', '新兴企业', 'sparkle'],
  ['bonds', '债券市场', 'vault'],
  ['property', '房地产市场', 'land'],
]);

function filtersFor(ui) {
  return { query: '', country: 'all', industry: 'all', sort: 'valuation', ...(ui.investmentFilters ?? {}) };
}

function filterCompanies(companies, filters) {
  const query = filters.query.trim().toLowerCase();
  return companies
    .filter((company) => filters.country === 'all' || company.countryId === filters.country)
    .filter((company) => filters.industry === 'all' || company.industryId === filters.industry)
    .filter((company) => !query || `${company.name} ${COUNTRY_BY_ID[company.countryId]?.shortName ?? ''} ${INDUSTRY_BY_ID[company.industryId]?.name ?? ''}`.toLowerCase().includes(query))
    .sort((a, b) => {
      if (filters.sort === 'profit') return (b.monthly?.profit ?? 0) - (a.monthly?.profit ?? 0);
      if (filters.sort === 'growth') return (b.monthly?.margin ?? 0) - (a.monthly?.margin ?? 0);
      if (filters.sort === 'debt') return (a.debt ?? 0) - (b.debt ?? 0);
      return (b.valuation ?? 0) - (a.valuation ?? 0);
    });
}

function stockTable(state, companies) {
  return `<div class="table-wrap"><table class="data-table investment-table"><thead><tr><th>企业</th><th>国家</th><th class="num">市值 / 估值</th><th class="num">股价 / 1%</th><th class="num">月利润</th><th class="num">负债</th><th class="num">份额</th><th>走势</th><th></th></tr></thead><tbody>
    ${companies.slice(0, 48).map((company) => {
      const country = COUNTRY_BY_ID[company.countryId];
      const industry = INDUSTRY_BY_ID[company.industryId];
      const price = (company.valuation ?? 0) / 100;
      const history = (company.priceHistory ?? []).slice(-12).map((point) => point.value ?? point.price ?? point);
      return `<tr class="investment-row" data-action="open-company" data-company-id="${company.id}">
        <td><span class="investment-company">${companyLogo(company, { size: 'sm' })}<span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(industry?.shortName ?? '')} · ${escapeHtml(country?.shortName ?? '')}</small></span></span></td>
        <td>${escapeHtml(country?.shortName ?? '')}</td>
        <td class="num">${formatMoney(company.valuation)}</td>
        <td class="num">${formatMoney(price)}<small class="table-secondary"> / 1%</small></td>
        <td class="num ${(company.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(company.monthly?.profit ?? 0)}</td>
        <td class="num">${formatMoney(company.debt ?? 0)}</td>
        <td class="num">${formatPercent(company.marketShare ?? 0, 1)}</td>
        <td>${miniSparkline(history.length > 1 ? history : [1, 1.02, 1.01, 1.04], { width: 70, height: 22, color: 'var(--forest)' })}</td>
        <td class="num"><button class="button button--small button--outline" data-action="open-buy-stake" data-company-id="${company.id}">投资</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function renderStocks(state, ui) {
  if (!ruleEnabled(state, 'stockMarket')) {
    return `<section class="panel investment-market-panel">${emptyState('股票市场未开启', '本局关闭了股票市场波动机制，股权报价不产生有效市场数据。企业收购与私募股权仍可通过企业档案进行。', 'markets', '<button class="button button--small button--primary" data-action="navigate" data-view="companies">打开企业档案</button>')}</section>`;
  }
  const filters = filtersFor(ui);
  const companies = filterCompanies(activeCompanies(state), filters);
  return `<section class="panel investment-market-panel">
    <div class="panel-head"><div><span class="eyebrow">EQUITY MARKET · ${companies.length} QUOTES</span><h2>全球股权市场</h2></div><span class="panel-head__meta">价格按 1% 股权参考价显示 · 点击企业查看档案</span></div>
    <div class="investment-filterbar">
      <label class="filter-search">${icon('search', { size: 14 })}<input type="search" placeholder="搜索企业、产业或国家" value="${escapeHtml(filters.query)}" data-investment-query /></label>
      <select class="select select--compact" data-investment-filter="country"><option value="all">全部国家</option>${COUNTRIES.map((country) => `<option value="${country.id}" ${filters.country === country.id ? 'selected' : ''}>${escapeHtml(country.shortName)}</option>`).join('')}</select>
      <select class="select select--compact" data-investment-filter="industry"><option value="all">全部产业</option>${INDUSTRIES.map((industry) => `<option value="${industry.id}" ${filters.industry === industry.id ? 'selected' : ''}>${escapeHtml(industry.shortName)}</option>`).join('')}</select>
      <select class="select select--compact" data-investment-filter="sort"><option value="valuation" ${filters.sort === 'valuation' ? 'selected' : ''}>按估值</option><option value="profit" ${filters.sort === 'profit' ? 'selected' : ''}>按利润</option><option value="growth" ${filters.sort === 'growth' ? 'selected' : ''}>按利润率</option><option value="debt" ${filters.sort === 'debt' ? 'selected' : ''}>低负债优先</option></select>
    </div>
    ${!ruleEnabled(state, 'stockMarket') ? `<div class="inline-callout">${icon('info', { size: 14 })} 股票市场波动已关闭：股权交易仍可进行，但报价不会随市场情绪波动。</div>` : ''}
    ${companies.length ? stockTable(state, companies) : emptyState('没有符合条件的报价', '调整国家、产业或搜索关键词，或者推进时间等待新的企业出现。', 'search')}
  </section>`;
}

function renderAcquisitions(state, player) {
  const targets = listAcquisitionTargets(state).slice(0, 16);
  const available = player.cash + maxBorrowing(state);
  return `<section class="panel investment-market-panel">
    <div class="panel-head"><div><span class="eyebrow">M&A DESK · ${ruleEnabled(state, 'hostileTakeover') ? 'HOSTILE WINDOW OPEN' : 'NEGOTIATED DEALS'}</span><h2>企业收购窗口</h2></div><span class="panel-head__meta">可动用资金 ${formatMoney(available)}</span></div>
    <div class="acquisition-list">${targets.length ? targets.map((target) => {
      const canAfford = target.price <= available;
      const financing = acquisitionFunding(state, target.price).debtPortion;
      return `<div class="acquisition-row ${!target.eligible ? 'is-locked' : ''}">${companyLogo(target.company, { size: 'md' })}<div class="acquisition-row__identity"><strong>${escapeHtml(target.company.name)}</strong><small>${escapeHtml(target.seller?.name ?? '独立股东')} · ${escapeHtml(INDUSTRY_BY_ID[target.company.industryId]?.shortName ?? '')}</small></div><span class="acquisition-row__value">${formatMoney(target.company.valuation)}<small>估值</small></span><span class="acquisition-row__value">${formatMoney(target.price)}<small>要约价</small></span><span class="acquisition-row__reason">${target.eligible ? (canAfford ? (financing > 0 ? `需融资 ${formatMoney(financing)}` : '现金可覆盖') : '现金与授信不足') : escapeHtml(target.reason)}</span><button class="button button--small ${target.eligible && canAfford ? 'button--primary' : 'button--disabled'}" ${target.eligible && canAfford ? `data-action="open-acquire" data-company-id="${target.company.id}"` : 'disabled'}>${target.eligible && canAfford ? '发起要约' : '暂不可行'}</button></div>`;
    }).join('') : emptyState('暂无收购标的', '推进时间，或开启敌意收购规则以扩大目标池。', 'merge')}</div>
  </section>`;
}

function renderStartups(state, ui) {
  const filters = filtersFor(ui);
  const currentYear = state.clock.startYear + Math.floor(state.clock.tick / 360);
  const startups = filterCompanies(activeCompanies(state), { ...filters, sort: 'growth' })
    .filter((company) => currentYear - (company.foundedYear ?? currentYear) <= 8 || (company.valuation ?? 0) < 160)
    .slice(0, 22);
  return `<section class="panel investment-market-panel">
    <div class="panel-head"><div><span class="eyebrow">EMERGING COMPANIES · EARLY STAGE</span><h2>新兴企业</h2></div><span class="panel-head__meta">按利润率与成长阶段筛选 · ${startups.length} 个标的</span></div>
    <div class="startup-grid">${startups.length ? startups.map((company) => {
      const industry = INDUSTRY_BY_ID[company.industryId];
      const country = COUNTRY_BY_ID[company.countryId];
      return `<article class="startup-card"><div class="startup-card__head">${companyLogo(company, { size: 'lg' })}<div><span class="eyebrow">${escapeHtml(industry?.shortName ?? '')} · ${escapeHtml(country?.shortName ?? '')}</span><h3>${escapeHtml(company.name)}</h3><small>${company.foundedYear} 年成立 · 第 ${Math.max(1, currentYear - (company.foundedYear ?? currentYear))} 年</small></div></div><p>${escapeHtml(company.personality ?? '正在寻找资本的年轻企业。')}</p><div class="startup-card__metrics"><div><span>估值</span><strong>${formatMoney(company.valuation)}</strong></div><div><span>利润率</span><strong class="${(company.monthly?.margin ?? 0) >= 0 ? 'positive' : 'negative'}">${formatPercent(company.monthly?.margin ?? 0, 1)}</strong></div><div><span>技术</span><strong>${formatNumber(company.technology ?? 0, 0)}</strong></div></div><div class="startup-card__foot"><span>1% 股权约 ${formatMoney(minorityStakePrice(state, company, 0.01))}</span><button class="button button--small button--primary" data-action="open-buy-stake" data-company-id="${company.id}">投资</button></div></article>`;
    }).join('') : emptyState('暂无新兴企业', '世界还没有产生足够年轻的独立企业。推进时间，或降低筛选门槛。', 'sparkle')}</div>
  </section>`;
}

function renderBonds(state) {
  if (!ruleEnabled(state, 'advancedFinance')) {
    return `<section class="panel investment-market-panel">${emptyState('债券市场未开启', '本局关闭了高级金融工具。开启高级金融规则后，国债与固定收益组合才会进入市场。', 'vault')}</section>`;
  }
  const bonds = bondList(state);
  const holdings = state.player.holdings?.bonds ?? [];
  return `<section class="panel investment-market-panel">
    <div class="panel-head"><div><span class="eyebrow">FIXED INCOME · GOVERNMENT BONDS</span><h2>债券市场</h2></div><span class="panel-head__meta">票息与到期本金计入集团现金流</span></div>
    <div class="bond-market-grid">${bonds.map((bond) => `<article class="bond-card"><div class="bond-card__head"><span class="eyebrow">${escapeHtml(bond.rating)} · ${escapeHtml(bond.countryId.toUpperCase())}</span><strong>${escapeHtml(bond.issuerName)}</strong><small>${Math.max(1, Math.ceil((bond.maturityTick - state.clock.tick) / 30))} 个月到期</small></div><div class="bond-card__yield"><strong>${formatPercent(bond.couponRate, 2)}</strong><span>票息</span></div><div class="bond-card__meta"><span>净价 <b>${formatNumber(bond.price, 2)}</b></span><span>到期收益 <b>${formatPercent(bond.marketYield, 2)}</b></span></div><button class="button button--small button--outline" data-action="open-bond" data-bond-id="${bond.id}">买入</button></article>`).join('')}</div>
    <div class="bond-holdings"><div class="panel-head"><div><span class="eyebrow">YOUR FIXED INCOME</span><h3>债券持仓</h3></div><span class="panel-head__meta">${holdings.length} 笔</span></div>${holdings.length ? `<div class="table-wrap"><table class="data-table data-table--compact"><thead><tr><th>发行人</th><th class="num">面值</th><th class="num">票息</th><th class="num">累计票息</th><th class="num">到期</th><th></th></tr></thead><tbody>${holdings.map((holding) => `<tr><td><strong class="table-primary">${escapeHtml(holding.issuerName)}</strong></td><td class="num">${formatMoney(holding.faceValue)}</td><td class="num">${formatPercent(holding.couponRate, 2)}</td><td class="num">${formatMoney(holding.couponIncome ?? 0)}</td><td class="num">${Math.max(0, Math.ceil((holding.maturityTick - state.clock.tick) / 30))} 月</td><td class="num"><button class="button button--small button--ghost" data-action="sell-bond" data-holding-id="${holding.id}">卖出</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">尚无债券持仓。国债适合停放短期现金，但价格会随利率变化。</p>'}</div>
  </section>`;
}

function renderProperty(state) {
  const properties = playerProperties(state);
  if (!ruleEnabled(state, 'realEstate')) return `<section class="panel investment-market-panel">${emptyState('房地产市场未开启', '本局没有启用房地产机制。核心经营、股票与债券仍然可用。', 'land')}</section>`;
  const regions = Object.values(state.world.regions).sort((a, b) => (b.propertyIndex ?? 0) - (a.propertyIndex ?? 0)).slice(0, 9);
  return `<section class="panel investment-market-panel">
    <div class="panel-head"><div><span class="eyebrow">REAL ASSETS · INCOME PROPERTY</span><h2>房地产市场</h2></div><button class="button button--small button--primary" data-action="open-buy-property">${icon('plus', { size: 14 })} 买入物业</button></div>
    <div class="property-market-grid">${regions.map((region) => `<button class="property-region" data-action="open-buy-property" data-region-id="${region.id}"><span class="eyebrow">${escapeHtml(region.name)}</span><strong>${formatNumber(region.propertyIndex ?? 0, 1)}</strong><small>地产指数 · 租金收益与房产税随区域变化</small></button>`).join('')}</div>
    <div class="panel-head"><div><span class="eyebrow">YOUR PROPERTY</span><h3>物业持仓</h3></div><span class="panel-head__meta">${properties.length} 项 · ${formatMoney(properties.reduce((total, item) => total + (item.currentValue ?? 0), 0))}</span></div>
    ${properties.length ? `<div class="table-wrap"><table class="data-table data-table--compact"><thead><tr><th>物业</th><th>区域</th><th class="num">价值</th><th class="num">月租金</th><th class="num">收益率</th><th></th></tr></thead><tbody>${properties.map((property) => `<tr><td><strong class="table-primary">${escapeHtml(property.region?.name ? `${property.region.name}收益物业` : '商业物业')}</strong><small class="table-secondary">购入 ${formatMoney(property.purchasePrice ?? 0)}</small></td><td>${escapeHtml(property.region?.name ?? '')}</td><td class="num">${formatMoney(property.currentValue ?? 0)}</td><td class="num">${formatMoney(property.monthlyIncome ?? 0)}</td><td class="num">${formatPercent(property.yieldRate ?? 0, 2)}</td><td class="num"><button class="button button--small button--ghost" data-action="sell-property" data-holding-id="${property.id}">卖出</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('还没有物业', '买入能产生租金的商业物业，作为集团现金流与通胀对冲。', 'land')}
  </section>`;
}

export function renderInvestment(state, ui) {
  const player = playerSnapshot(state);
  const tab = ui.investmentTab ?? 'stocks';
  return `<div class="view view--investment">
    <header class="page-head"><div><span class="eyebrow">GLOBAL INVESTMENT DESK · ${activeCompanies(state).length} COMPANIES</span><h1>投资市场</h1><p>股权、收购、新兴企业、国债与物业，共用一套真实的集团现金与资产负债表。</p></div><div class="page-head__meta"><span class="page-stat"><small>可投资现金</small><strong>${formatMoney(player.cash)}</strong></span><span class="page-stat"><small>金融资产</small><strong>${formatMoney((player.group.portfolioValue ?? 0) + (state.player.holdings?.bonds ?? []).reduce((total, holding) => total + (holding.faceValue ?? 0), 0))}</strong></span></div></header>
    <div class="investment-command-strip"><div><span>集团估值</span><strong>${formatMoney(player.netWorth)}</strong></div><div><span>可用授信</span><strong>${formatMoney(maxBorrowing(state))}</strong></div><div><span>资本指数</span><strong>${formatNumber(player.indexValue, 1)} <small class="${player.indexChange >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(player.indexChange)}</small></strong></div><div><span>组合企业</span><strong>${player.companyCount} 家</strong></div><div><span>本月并购</span><strong>${state.world.stats?.playerAcquisitions ?? 0} 次</strong></div></div>
    <div class="view-tabs investment-tabs">${TABS.map(([id, label, iconName]) => `<button class="view-tab ${tab === id ? 'is-active' : ''}" data-action="investment-tab" data-tab="${id}">${icon(iconName, { size: 14 })} ${escapeHtml(label)}</button>`).join('')}</div>
    ${tab === 'acquisitions' ? renderAcquisitions(state, player) : tab === 'startups' ? renderStartups(state, ui) : tab === 'bonds' ? renderBonds(state) : tab === 'property' ? renderProperty(state) : renderStocks(state, ui)}
  </div>`;
}
