/**
 * 市场：全球十大产业的价格、供需、竞争格局与进入机会。
 */
import { COUNTRIES } from '../../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../../data/industries.js';
import { INDUSTRY_CHAINS } from '../../data/economy.js';
import { costShockPreview } from '../../sim/supplyChain.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedPercent,
} from '../../core/format.js';
import {
  allIndustrySummaries,
  industryMarkets,
  industrySummary,
  opportunityList,
  getPlayerCompanies,
} from '../../sim/selectors.js';
import {
  areaChart,
  delta,
  emptyState,
  groupAvatar,
  icon,
  industryPill,
  miniSparkline,
  pill,
  progress,
  sectionHeading,
  statCard,
} from '../components.js';
import { activeEffectsOf } from '../../sim/events.js';

function industryPriceSeries(state, industryId) {
  const markets = Object.values(state.world.markets).filter((market) => market.industryId === industryId);
  if (!markets.length) return [];
  const length = Math.min(...markets.map((market) => market.history?.length ?? 0));
  const points = [];
  for (let index = 0; index < length; index += 1) {
    const slice = markets.map((market) => market.history[market.history.length - length + index]);
    const prices = slice.map((point) => point.priceIndex);
    points.push({
      x: index,
      y: prices.reduce((total, value) => total + value, 0) / prices.length,
      label: `${slice[0].year}.${String(slice[0].month).padStart(2, '0')}`,
    });
  }
  return points;
}

function industryCard(item, selected) {
  const series = item.markets.flatMap((entry) => entry.market.history?.slice(-8).map((point) => point.priceIndex) ?? []);
  const tone = item.avgChange >= 0 ? 'positive' : 'negative';
  return `<button class="industry-card ${selected ? 'is-selected' : ''}" data-action="select-industry" data-industry-id="${item.definition.id}" style="--industry-color:${item.definition.color}">
    <span class="industry-card__top">
      <span class="industry-card__icon">${icon(item.definition.icon, { size: 18 })}</span>
      <span class="industry-card__code">${item.definition.code}</span>
      <span class="delta ${tone}">${item.avgChange >= 0 ? '↑' : '↓'} ${formatPercent(Math.abs(item.avgChange), 1)}</span>
    </span>
    <strong class="industry-card__name">${escapeHtml(item.definition.name)}</strong>
    <span class="industry-card__price">${formatNumber(item.avgPrice, 1)}<small>价格指数</small></span>
    <span class="industry-card__meta">供需比 <b>${formatNumber(item.gap, 2)}×</b><em>玩家份额 ${formatPercent(item.playerShare, 1)}</em></span>
    <span class="industry-card__spark">${miniSparkline(series, { width: 160, height: 30, color: item.avgChange >= 0 ? 'var(--positive)' : 'var(--negative)' })}</span>
  </button>`;
}

function renderIndustryDetail(state, summary) {
  const industry = summary.definition;
  const markets = industryMarkets(state, industry.id);
  const playerCompanies = getPlayerCompanies(state).filter((company) => company.industryId === industry.id);
  const series = industryPriceSeries(state, industry.id);
  const effects = activeEffectsOf(state).filter(
    (effect) => !effect.industryId || effect.industryId === industry.id,
  );
  const bestMarket = markets.slice().sort((a, b) => b.gap - a.gap)[0];
  const bestRegion = bestMarket
    ? state.world.regions[
        Object.values(state.world.regions)
          .filter((region) => region.countryId === bestMarket.country.id)
          .sort(
            (a, b) =>
              (b.industryBias[industry.id] ?? 0) * b.businessClimate -
              (a.industryBias[industry.id] ?? 0) * a.businessClimate,
          )[0]?.id
      ]
    : null;
  return `<section class="panel market-detail">
    <div class="market-detail__head">
      <div class="market-detail__identity">
        <span class="market-detail__icon" style="--industry-color:${industry.color}">${icon(industry.icon, { size: 22 })}</span>
        <div><span class="eyebrow">${industry.code} · ${escapeHtml(industry.name)}</span><h2>${escapeHtml(industry.good)}市场</h2><p>${escapeHtml(industry.description)}</p></div>
      </div>
      <div class="market-detail__actions">
        <button class="button button--outline button--small" data-action="open-market" data-industry-id="${industry.id}">${icon('search', { size: 14 })} 竞争情报</button>
        <button class="button button--primary button--small" data-action="quick-build" data-country-id="${bestMarket?.country.id ?? state.config.basic.hqCountryId}" data-region-id="${bestRegion?.id ?? ''}" data-industry-id="${industry.id}">进入市场 ${icon('arrowRight', { size: 13 })}</button>
      </div>
    </div>
    <div class="market-detail__kpis">
      <div><span>全球需求</span><strong>${formatMoney(summary.demand)}</strong><small>每月可服务市场</small></div>
      <div><span>有效供给</span><strong>${formatMoney(summary.supply)}</strong><small>重点企业产能</small></div>
      <div><span>成交额</span><strong>${formatMoney(summary.sold)}</strong><small>成交率 ${formatPercent(Math.min(1, summary.supply > 0 ? summary.sold / summary.supply : 0), 1)}</small></div>
      <div><span>你的份额</span><strong>${formatPercent(summary.playerShare, 1)}</strong><small>${playerCompanies.length} 家企业 · ${formatMoney(summary.playerRevenue)}/月</small></div>
    </div>
    <div class="market-detail__chart-grid">
      <div class="market-chart">
        <div class="market-chart__head"><span>世界价格指数</span><span>${delta(summary.avgChange)} 本月</span></div>
        ${areaChart(series, {
          width: 720,
          height: 210,
          color: industry.color,
          yFormatter: (value) => formatNumber(value, 0),
        })}
      </div>
      <div class="market-competition">
        <span class="eyebrow">COMPETITIVE LANDSCAPE</span>
        <h3>主要竞争者</h3>
        ${summary.topGroups.length ? summary.topGroups.map((entry) => `<div class="competitor-row ${entry.group.isPlayer ? 'is-player' : ''}">
          ${groupAvatar(entry.group, 'tiny')}
          <span><strong>${escapeHtml(entry.group.name)}</strong><small>${escapeHtml(entry.group.countryId ? COUNTRIES.find((c) => c.id === entry.group.countryId)?.shortName : '')}</small></span>
          <em>${formatPercent(entry.share, 1)}</em>
        </div>`).join('') : `<p class="muted">市场尚未形成稳定份额。</p>`}
        <div class="market-effect-list">
          ${effects.length ? effects.map((effect) => `<span class="effect-tag">${icon(effect.type === 'crisis' ? 'storm' : 'sparkle', { size: 12 })}${escapeHtml(effect.label ?? effect.type)}</span>`).join('') : `<span class="muted">暂无临时产业冲击</span>`}
        </div>
      </div>
    </div>
    <div class="table-wrap market-table-wrap">
      <table class="data-table">
        <thead><tr><th>国家市场</th><th class="num">价格指数</th><th class="num">月变化</th><th class="num">需求</th><th class="num">供给</th><th class="num">供需比</th><th>份额领先</th><th class="num">你的份额</th></tr></thead>
        <tbody>
          ${markets.map((entry) => {
            const leader = entry.leader;
            return `<tr class="is-clickable" data-action="open-country" data-country-id="${entry.country.id}">
              <td><span class="country-inline"><i style="background:${entry.country.color}">${escapeHtml(entry.country.emblem)}</i><strong>${escapeHtml(entry.country.shortName)}</strong></span></td>
              <td class="num">${formatNumber(entry.market.priceIndex, 1)}</td>
              <td class="num ${entry.market.priceChange >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(entry.market.priceChange)}</td>
              <td class="num">${formatMoney(entry.market.demand, { decimals: 0 })}</td>
              <td class="num">${formatMoney(entry.market.supply, { decimals: 0 })}</td>
              <td class="num"><span class="gap-badge ${entry.gap > 1.1 ? 'is-tight' : entry.gap < 0.88 ? 'is-loose' : ''}">${formatNumber(entry.gap, 2)}×</span></td>
              <td>${leader ? `<span class="leader-inline">${groupAvatar(leader, 'tiny')} ${escapeHtml(leader.name)}</span>` : '<span class="muted">分散</span>'}</td>
              <td class="num">${formatPercent(entry.playerShare, 1)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  </section>`;
}

function renderPlayerExposure(state, summary) {
  const playerCompanies = getPlayerCompanies(state).filter((company) => company.industryId === summary.definition.id);
  return `<section class="panel player-exposure">
    <div class="panel-head">
      <div><span class="eyebrow">YOUR POSITION</span><h2>你在${escapeHtml(summary.definition.shortName)}的布局</h2></div>
      <button class="text-button" data-action="navigate" data-view="companies">管理企业 ${icon('arrowRight', { size: 12 })}</button>
    </div>
    ${playerCompanies.length
      ? `<div class="exposure-grid">${playerCompanies.map((company) => `<button class="exposure-card" data-action="open-company" data-company-id="${company.id}">
          <span class="exposure-card__head">${industryPill(summary.definition)} ${pill(company.status === 'active' ? '经营中' : company.status, 'positive')}</span>
          <strong>${escapeHtml(company.name)}</strong>
          <div class="exposure-card__numbers">
            <span><small>月营收</small>${formatMoney(company.monthly?.revenue ?? 0)}</span>
            <span><small>利润率</small><b class="${(company.monthly?.margin ?? 0) >= 0 ? 'positive' : 'negative'}">${formatPercent(company.monthly?.margin ?? 0, 1)}</b></span>
            <span><small>产能利用</small>${formatPercent(company.utilization ?? 0, 0)}</span>
          </div>
          <div class="exposure-card__footer">${icon('search', { size: 13 })} 查看企业档案</div>
        </button>`).join('')}</div>`
      : emptyState('尚未进入该产业', '市场缺口与高价格指数可能意味着进入窗口。也可以收购一家现有企业更快获得产能。', 'chart', `<button class="button button--small button--primary" data-action="open-build-company" data-industry-id="${summary.definition.id}">评估进入</button>`)}
  </section>`;
}

function renderSupplyChainPanel(state, summary) {
  const chain = INDUSTRY_CHAINS[summary.definition.id];
  if (!chain) return '';
  const markets = Object.values(state.world.markets).filter((market) => market.industryId === summary.definition.id);
  const finalDemand = markets.reduce((total, market) => total + (market.finalDemand ?? market.demand), 0);
  const intermediate = markets.reduce((total, market) => total + (market.intermediateDemand ?? 0), 0);
  const upstream = (chain.inputs ?? []).map((input) => {
    const inputMarkets = Object.values(state.world.markets).filter((market) => market.industryId === input.industryId);
    const avgPrice = inputMarkets.reduce((total, market) => total + market.priceIndex, 0) / Math.max(1, inputMarkets.length);
    return {
      ...input,
      industry: INDUSTRY_BY_ID[input.industryId],
      avgPrice,
      shock: costShockPreview(state, input.industryId, 0.1).find((item) => item.industryId === summary.definition.id),
    };
  });
  const downstream = Object.entries(INDUSTRY_CHAINS)
    .map(([industryId, downstreamChain]) => {
      const input = downstreamChain.inputs?.find((item) => item.industryId === summary.definition.id);
      return input ? { industryId, industry: INDUSTRY_BY_ID[industryId], coefficient: input.coefficient } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.coefficient - a.coefficient);
  return `<section class="panel supply-chain-panel">
    <div class="panel-head">
      <div><span class="eyebrow">INDUSTRIAL LINKAGE · ${escapeHtml(summary.definition.code)}</span><h2>产业链传导</h2></div>
      <span class="panel-head__meta">最终需求 ${formatPercent(finalDemand / Math.max(1, finalDemand + intermediate), 0)} · 中间品 ${formatPercent(intermediate / Math.max(1, finalDemand + intermediate), 0)}</span>
    </div>
    <div class="chain-columns">
      <div class="chain-column">
        <span class="eyebrow">UPSTREAM INPUTS</span>
        ${upstream.length ? upstream.map((input) => `<div class="chain-row">
          <span>${escapeHtml(input.industry?.shortName ?? '')}</span>
          <strong>${formatPercent(input.coefficient, 1)}</strong>
          <small>价格 ${formatNumber(input.avgPrice, 1)} · 10% 价格冲击 → 成本 ${formatPercent(input.shock?.costImpact ?? 0, 2)}</small>
        </div>`).join('') : `<p class="muted">该产业没有显著的上游中间投入。</p>`}
      </div>
      <div class="chain-column">
        <span class="eyebrow">DOWNSTREAM LINKAGE</span>
        ${downstream.length ? downstream.map((entry) => `<div class="chain-row">
          <span>${escapeHtml(entry.industry?.shortName ?? '')}</span>
          <strong>${formatPercent(entry.coefficient, 1)}</strong>
          <small>投入占该产业产出比例</small>
        </div>`).join('') : `<p class="muted">该产业主要面对最终消费者。</p>`}
      </div>
    </div>
    <div class="chain-note">${icon('info', { size: 14 })} 上游价格通过投入成本指数进入企业损益；下游需求通过中间品需求进入市场撮合。能源、金属与农产品价格会跨产业传导。</div>
  </section>`;
}

export function renderMarkets(state, ui) {
  const summaries = allIndustrySummaries(state);
  const selectedId = ui.selectedIndustryId ?? summaries.slice().sort((a, b) => b.gap - a.gap)[0]?.definition.id ?? INDUSTRIES[0].id;
  const summary = industrySummary(state, selectedId) ?? summaries[0];
  const opportunities = opportunityList(state, 4);
  const totalDemand = summaries.reduce((total, item) => total + item.demand, 0);
  const totalSupply = summaries.reduce((total, item) => total + item.supply, 0);
  const avgPrice = summaries.reduce((total, item) => total + item.avgPrice, 0) / Math.max(1, summaries.length);
  return `<div class="view view--markets">
    <header class="page-head">
      <div>
        <span class="eyebrow">GOODS & SERVICES · 10 SECTORS</span>
        <h1>市场</h1>
        <p>价格不是凭空的数字：它来自区域需求、企业产能、贸易摩擦与竞争者的每一次决策。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>全球平均价格指数</small><strong>${formatNumber(avgPrice, 1)}</strong></span>
        <span class="page-stat"><small>供需覆盖</small><strong>${formatPercent(totalSupply > 0 ? Math.min(1, totalDemand / totalSupply) : 0, 1)}</strong></span>
        <button class="button button--outline button--small" data-action="navigate" data-view="events">${icon('events', { size: 14 })} 市场事件</button>
      </div>
    </header>
    <div class="industry-selector">
      ${summaries.map((item) => industryCard(item, item.definition.id === summary.definition.id)).join('')}
    </div>
    <div class="market-layout">
      ${renderIndustryDetail(state, summary)}
      <div class="market-side-stack">
        ${renderPlayerExposure(state, summary)}
        <section class="panel market-note-panel">
          <span class="eyebrow">HOW TO READ THIS</span>
          <h3>读懂市场</h3>
          <p>需求来自区域 GDP、产业结构、消费能力与价格。供给来自重点企业的产能。当供需比大于 1，价格与利润倾向于上升。</p>
          <div class="market-note-metrics">
            <span><i class="legend-dot legend-dot--gold"></i> 供需比 &gt; 1.10：紧缺</span>
            <span><i class="legend-dot legend-dot--ink"></i> 0.88–1.10：均衡</span>
            <span><i class="legend-dot legend-dot--red"></i> &lt; 0.88：过剩</span>
          </div>
          <p class="muted">模型只追踪“重点企业”可服务市场，不代表完整国民经济。</p>
        </section>
      </div>
    </div>
    ${renderSupplyChainPanel(state, summary)}
    <section class="panel cross-opportunities">
      <div class="panel-head">
        <div><span class="eyebrow">CROSS-BORDER OPPORTUNITIES</span><h2>值得研究的市场缺口</h2></div>
        <span class="panel-head__meta">按需求缺口 × 市场准入排序</span>
      </div>
      <div class="opportunity-table">
        ${opportunities.map((entry, index) => `<div class="opportunity-row">
          <span class="opportunity-row__index">${String(index + 1).padStart(2, '0')}</span>
          <span class="country-inline"><i style="background:${entry.country.color}">${escapeHtml(entry.country.emblem)}</i><strong>${escapeHtml(entry.country.shortName)}</strong></span>
          ${industryPill(entry.industry)}
          <span class="opportunity-row__regions">${escapeHtml(entry.region?.name ?? '')}</span>
          <span class="opportunity-row__gap"><strong>${formatNumber(entry.gap, 2)}×</strong><small>供需比</small></span>
          <span class="opportunity-row__price">${formatNumber(entry.priceIndex, 1)}<small>价格</small></span>
          <button class="button button--small button--outline" data-action="quick-build" data-country-id="${entry.country.id}" data-region-id="${entry.region?.id ?? ''}" data-industry-id="${entry.industry.id}">评估进入</button>
        </div>`).join('')}
      </div>
    </section>
  </div>`;
}
