/**
 * 世界棋盘：区域参数、商业影响力与国家宏观环境。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPercentNumber,
  formatPopulation,
  formatSignedPercent,
} from '../../core/format.js';
import {
  allCountrySummaries,
  countrySummary,
  regionSummary,
} from '../../sim/selectors.js';
import {
  barMeter,
  countryBadge,
  emptyState,
  groupAvatar,
  icon,
  industryPill,
  pill,
  progress,
  sectionHeading,
} from '../components.js';
import { renderWorldMap, mapLegend, mapLayerDescription } from '../map.js';
import { influenceTier } from '../../sim/influence.js';
import { MAP_LAYERS, countryCapability } from '../../data/branding.js';
import { countryCrest } from '../branding.js';
import { renderWarPanel } from './haoliyou.js';

function countryTabs(state, selectedCountryId) {
  return `<div class="country-tabs">
    ${COUNTRIES.map((country) => {
      const summary = countrySummary(state, country.id);
      return `<button class="country-tab ${country.id === selectedCountryId ? 'is-active' : ''}" data-action="select-country" data-country-id="${country.id}">
        <span class="country-tab__emblem" style="--country-color:${country.color};--country-soft:${country.colorSoft}">${countryCrest(country, { size: 'sm' })}</span>
        <span><strong>${escapeHtml(country.shortName)}</strong><small>你的影响力 ${formatPercent(summary?.playerInfluence ?? 0, 1)}</small></span>
        <i class="country-tab__line"><b style="width:${Math.min(100, (summary?.playerInfluence ?? 0) * 240)}%"></b></i>
      </button>`;
    }).join('')}
  </div>`;
}

function countryDossier(state, summary) {
  const country = summary.definition;
  const macro = summary.macro;
  const board = summary.influence.slice(0, 4);
  const playerRank = summary.playerRank;
  const capability = countryCapability(country.id);
  return `<aside class="panel country-dossier" style="--country-color:${country.color};--country-soft:${country.colorSoft}">
    <div class="country-dossier__head">
      <span class="country-dossier__emblem">${countryCrest(country, { size: 'lg', showCode: true })}</span>
      <div><span class="eyebrow">${escapeHtml(country.archetype)}</span><h2>${escapeHtml(country.name)}</h2><p>${escapeHtml(country.favorite)} · ${escapeHtml(country.currency.name)}（${country.currency.code}）</p></div>
    </div>
    <p class="country-dossier__desc">${escapeHtml(country.description)}</p>
    <div class="macro-grid">
      <div><span>GDP</span><strong>${formatMoney(summary.gdp * 1000, { decimals: 1 })}</strong><small class="${summary.gdpChange >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(summary.gdpChange)} 开局以来</small></div>
      <div><span>人口</span><strong>${formatPopulation(summary.population)}</strong><small>${formatNumber(summary.regions.length, 0)} 个区域</small></div>
      <div><span>企业税</span><strong>${formatPercent(macro.taxRate, 1)}</strong><small>基准利率 ${formatPercent(macro.policyRate, 2)}</small></div>
      <div><span>贸易开放</span><strong>${formatPercent(country.tradeOpenness, 0)}</strong><small>关税 ${formatPercent(macro.tariffRate, 1)}</small></div>
    </div>
    <div class="country-institution-grid">
      <div><span>失业率</span><strong>${formatPercentNumber(summary.labor?.unemployed / Math.max(0.01, summary.labor?.laborSupply || 1) * 100 ?? summary.unemployment, 1)}</strong><small>劳动力 ${formatNumber(summary.labor?.laborSupply ?? 0, 1)}M</small></div>
      <div><span>贸易差额</span><strong class="${(summary.trade?.balance ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(summary.trade?.balance ?? 0, { sign: true })}</strong><small>港口利用 ${formatPercent(summary.trade?.portUtilization ?? 0, 1)}</small></div>
      <div><span>消费税率</span><strong>${formatPercent(macro.consumptionTax ?? 0, 1)}</strong><small>房产税 ${formatPercent(macro.propertyTax ?? 0, 2)}</small></div>
      <div><span>财政收支</span><strong class="${(summary.fiscal?.balance ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(summary.fiscal?.balance ?? 0, { sign: true })}</strong><small>月度税收 ${formatMoney(summary.fiscal?.revenue?.total ?? 0)}</small></div>
    </div>
    <div class="country-meters">
      <div class="country-meters__head"><span>你的国家影响力</span><strong>第 ${playerRank ?? '—'} 位 · ${formatPercent(summary.playerInfluence, 1)}</strong></div>
      ${progress(Math.min(1, summary.playerInfluence / 0.4), { tone: 'gold' })}
      <small>全国加权影响力，非政治控制。</small>
    </div>
    <div class="country-capability-grid">
      <div><span>工业基础</span><strong>${formatNumber(capability.industry, 0)}</strong><i style="width:${capability.industry}%"></i></div>
      <div><span>技术水平</span><strong>${formatNumber(capability.technology, 0)}</strong><i style="width:${capability.technology}%"></i></div>
      <div><span>贸易与港口</span><strong>${formatNumber(capability.trade, 0)}</strong><i style="width:${capability.trade}%"></i></div>
      <div><span>治理效率</span><strong>${formatNumber(capability.governance, 0)}</strong><i style="width:${capability.governance}%"></i></div>
    </div>
    <div class="influence-mini-list">
      ${board.length ? board.map((entry) => `<div class="influence-mini ${entry.group.isPlayer ? 'is-player' : ''}">
        ${groupAvatar(entry.group, 'tiny')}
        <span><strong>${escapeHtml(entry.group.name)}</strong><small>${entry.group.isPlayer ? '你的集团' : entry.group.styleName}</small></span>
        <em>${formatPercent(entry.share, 1)}</em>
      </div>`).join('') : `<p class="muted">尚无集团建立显著影响力。</p>`}
    </div>
    <div class="country-dossier__actions">
      <button class="button button--primary button--small" data-action="open-build-company" data-country-id="${country.id}">${icon('plus', { size: 14 })} 在此设立企业</button>
      <button class="button button--outline button--small" data-action="open-alliance">${icon('handshake', { size: 14 })} 建立联盟</button>
    </div>
    <div class="country-opening-note">${icon('info', { size: 14 })}<span>${escapeHtml(country.openingNote)}</span></div>
  </aside>`;
}

function regionParameter(label, value, tone = 'green', suffix = '') {
  return `<div class="region-param">
    <span>${escapeHtml(label)}</span>
    <div class="region-param__bar"><span class="region-param__fill region-param__fill--${tone}" style="width:${Math.max(2, value)}%"></span></div>
    <strong>${formatNumber(value, 1)}${suffix}</strong>
  </div>`;
}

function regionCard(state, region, index) {
  const playerId = state.player?.groupId;
  const playerShare = region.influence.find((item) => item.isPlayer)?.share ?? 0;
  const tier = influenceTier(playerShare);
  const leader = region.influence[0];
  const topOpportunity = region.opportunities[0];
  return `<article class="region-card" style="--country-color:${COUNTRY_BY_ID[region.definition.countryId].color}">
    <div class="region-card__head">
      <div class="region-card__index">0${index + 1}</div>
      <div><span class="eyebrow">${escapeHtml(region.definition.type.toUpperCase())} · ${escapeHtml(region.definition.capital)}</span><h3>${escapeHtml(region.definition.name)}</h3><p>${escapeHtml(region.definition.tagline)}</p></div>
      <span class="influence-tier influence-tier--${tier.tone}">${escapeHtml(tier.label)}</span>
    </div>
    <p class="region-card__desc">${escapeHtml(region.definition.description)}</p>
    <div class="region-quick-stats">
      <div><span>区域 GDP</span><strong>${formatMoney(region.state.gdp * 1000, { decimals: 1 })}</strong></div>
      <div><span>人口</span><strong>${formatPopulation(region.state.population)}</strong></div>
      <div><span>失业率</span><strong>${formatPercentNumber(region.state.unemployment, 1)}</strong></div>
      <div><span>营商环境</span><strong>${formatNumber(region.state.businessClimate, 1)}</strong></div>
    </div>
    <div class="region-params">
      ${regionParameter('基础设施', region.state.infrastructure, region.state.infrastructure > 60 ? 'green' : 'gold')}
      ${regionParameter('技术人才', region.state.training, region.state.training > 60 ? 'green' : 'gold')}
      ${regionParameter('公共卫生', region.state.sanitation, region.state.sanitation > 55 ? 'green' : 'red')}
      ${regionParameter('腐败压力', region.state.corruption, region.state.corruption > 50 ? 'red' : 'green')}
    </div>
    <div class="region-influence-row">
      <div class="region-influence-row__leader">
        <span class="eyebrow">影响力领先</span>
        ${leader ? `${groupAvatar(leader.group, 'tiny')}<strong>${escapeHtml(leader.group.name)}</strong><em>${formatPercent(leader.share, 1)}</em>` : '<span class="muted">暂无</span>'}
      </div>
      <div class="region-influence-row__player">
        <span class="eyebrow">你的份额</span>
        <strong>${formatPercent(playerShare, 1)}</strong>
        <div>${progress(Math.min(1, playerShare / 0.35), { tone: 'gold' })}</div>
      </div>
    </div>
    <div class="region-opportunity">
      ${topOpportunity ? `${icon('chart', { size: 14 })}<span>${escapeHtml(topOpportunity.industry.shortName)}供需比 <strong>${formatNumber(topOpportunity.gap, 2)}×</strong></span>` : ''}
      <small>地产指数 ${formatNumber(region.state.propertyIndex, 1)}</small>
    </div>
    <div class="region-card__actions">
      <button class="button button--small button--outline" data-action="open-region" data-region-id="${region.definition.id}">区域档案</button>
      <button class="button button--small button--ghost" data-action="open-region-invest" data-region-id="${region.definition.id}">${icon('land', { size: 13 })} 公共投资</button>
      <button class="button button--small button--primary" data-action="quick-build" data-country-id="${region.definition.countryId}" data-region-id="${region.definition.id}" data-industry-id="${topOpportunity?.industry.id ?? 'advanced'}">在此建企</button>
    </div>
  </article>`;
}

function countryMarketBoard(summary) {
  return `<section class="panel country-market-board">
    <div class="panel-head">
      <div><span class="eyebrow">SECTOR MAP</span><h2>${escapeHtml(summary.definition.shortName)}的产业机会</h2></div>
      <button class="text-button" data-action="navigate" data-view="markets">全市场 ${icon('arrowRight', { size: 13 })}</button>
    </div>
    <div class="sector-opportunity-grid">
      ${summary.industries.slice(0, 6).map((entry) => `<button class="sector-opportunity" data-action="open-market" data-industry-id="${entry.industry.id}">
        <span class="sector-opportunity__icon" style="--industry-color:${entry.industry.color}">${icon(entry.industry.icon, { size: 16 })}</span>
        <span class="sector-opportunity__copy">
          <strong>${escapeHtml(entry.industry.name)}</strong>
          <small>价格 ${formatNumber(entry.market.priceIndex, 1)} · 需求 ${formatMoney(entry.market.demand, { decimals: 0 })}</small>
        </span>
        <span class="sector-opportunity__gap ${entry.gap > 1.1 ? 'positive' : entry.gap < 0.85 ? 'negative' : 'neutral'}">${formatNumber(entry.gap, 2)}×</span>
      </button>`).join('')}
    </div>
  </section>`;
}

export function renderWorld(state, ui) {
  const selectedCountryId = ui.selectedCountryId ?? state.config.basic.hqCountryId;
  const summary = countrySummary(state, selectedCountryId) ?? countrySummary(state, COUNTRIES[0].id);
  const regions = summary.regions.map((region) => regionSummary(state, region.id)).filter(Boolean);
  const playerCompanies = summary.playerCompanies;
  const layer = MAP_LAYERS.some((item) => item.id === ui.mapLayer) ? ui.mapLayer : 'gdp';
  return `<div class="view view--world">
    <header class="page-head">
      <div>
        <span class="eyebrow">VIRTUAL WORLD ATLAS · 7 POLITIES · 22 REGIONS</span>
        <h1>全球地图</h1>
        <p>七国、二十一个经济区。切换图层，把人口、产业、影响力与投资机会放到同一张商业地图上。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>你的业务版图</small><strong>${playerCompanies.length} 家企业</strong></span>
        <button class="button button--outline button--small" data-action="open-region-invest" data-region-id="${summary.regions[0]?.id ?? ''}">${icon('land', { size: 14 })} 区域投资</button>
      </div>
    </header>
    ${countryTabs(state, summary.definition.id)}
    ${renderWarPanel(state, { compact: true })}
    <div class="map-layer-bar" role="tablist" aria-label="地图图层">
      <span class="map-layer-bar__label">${icon('layers', { size: 14 })} 数据图层</span>
      ${MAP_LAYERS.map((item) => `<button class="map-layer-chip ${layer === item.id ? 'is-active' : ''}" data-action="set-map-layer" data-layer="${item.id}" title="${escapeHtml(item.description)}"><span>${escapeHtml(item.short)}</span><small>${escapeHtml(item.label)}</small></button>`).join('')}
      <span class="map-layer-bar__description">${escapeHtml(mapLayerDescription(layer))}</span>
    </div>
    <div class="world-main-grid">
      <section class="panel world-map-panel">
        <div class="panel-head">
          <div><span class="eyebrow">COMMERCIAL SPHERE · NOT TERRITORY</span><h2>商业势力地图</h2></div>
          <span class="panel-head__meta">点击国家或区域查看档案 · 当前图层：${escapeHtml(MAP_LAYERS.find((item) => item.id === layer)?.label ?? '')}</span>
        </div>
        ${renderWorldMap(state, {
          selectedCountryId: summary.definition.id,
          selectedRegionId: ui.selectedRegionId,
          className: 'ce-map--world',
          layer,
        })}
        <div class="map-footer-row">${mapLegend(state, layer)}<span>国家颜色代表政治集团；六边形与色阶代表当前图层的区域经济数据。地图为完全虚构的商业世界，不映射现实领土。</span></div>
      </section>
      ${countryDossier(state, summary)}
    </div>
    ${countryMarketBoard(summary)}
    <section class="world-regions">
      <div class="section-head-inline">
        <div><span class="eyebrow">REGIONAL ECONOMIES</span><h2>${escapeHtml(summary.definition.shortName)}的三个经济区</h2></div>
        <span class="section-head-inline__note">区域制度、公共卫生与培训均可被投资改善</span>
      </div>
      <div class="region-grid">
        ${regions.map((region, index) => regionCard(state, region, index)).join('')}
      </div>
    </section>
    <section class="world-bottom-grid">
      <div class="panel panel--player-presence">
        <div class="panel-head">
          <div><span class="eyebrow">YOUR PRESENCE</span><h2>在${escapeHtml(summary.definition.shortName)}的业务</h2></div>
          <button class="text-button" data-action="open-build-company" data-country-id="${summary.definition.id}">新设企业 ${icon('plus', { size: 12 })}</button>
        </div>
        ${playerCompanies.length
          ? `<div class="presence-list">${playerCompanies.slice(0, 4).map((company) => `<button class="presence-row" data-action="open-company" data-company-id="${company.id}">
              <span class="presence-row__dot" style="--industry-color:${INDUSTRY_BY_ID[company.industryId]?.color}"></span>
              <span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.name ?? '')} · ${escapeHtml(summary.definition.shortName)}</small></span>
              <span>${formatMoney(company.monthly?.revenue ?? 0)}<small>月营收</small></span>
              <span class="${(company.monthly?.margin ?? 0) >= 0 ? 'positive' : 'negative'}">${formatPercent(company.monthly?.margin ?? 0, 1)}<small>利润率</small></span>
            </button>`).join('')}</div>`
          : emptyState('尚未在此布局', '这里的机会正在等待一个愿意承担不确定性的家族。', 'building', `<button class="button button--small button--primary" data-action="open-build-company" data-country-id="${summary.definition.id}">开始布局</button>`)}
      </div>
      <div class="panel panel--country-note">
        <span class="eyebrow">INVESTMENT CLIMATE</span>
        <h2>${formatNumber(summary.avgBusinessClimate, 1)} <small>/ 100 营商环境</small></h2>
        <p>${escapeHtml(summary.definition.description)}</p>
        <div class="climate-stats">
          <span>基础设施均值 <strong>${formatNumber(summary.avgInfrastructure, 1)}</strong></span>
          <span>平均失业率 <strong>${formatPercentNumber(summary.unemployment, 1)}</strong></span>
          <span>货币 ${summary.definition.currency.code} <strong>${formatNumber(summary.macro.currencyRate, 3)}</strong></span>
          <span>通胀 <strong>${formatPercent(summary.macro.inflation, 2)}</strong></span>
        </div>
        <div class="country-note-callout">${icon('info', { size: 14 })}<span>制度问题通过治理、培训与公共卫生参数表达，不归因于任何地区的居民。</span></div>
      </div>
    </section>
  </div>`;
}
