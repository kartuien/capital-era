/**
 * 区域控制：把七国经济区与争议岛屿放在同一张经营地图上。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { REGIONS } from '../../data/regions.js';
import { topProductPreferences } from '../../data/products.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent, formatPopulation } from '../../core/format.js';
import { regionSummary } from '../../sim/selectors.js';
import { influenceTier } from '../../sim/influence.js';
import { countryCrest } from '../branding.js';
import { emptyState, groupAvatar, icon, progress } from '../components.js';

function controlCard(state, region) {
  const country = COUNTRY_BY_ID[region.state.countryId] ?? COUNTRY_BY_ID[region.definition.countryId];
  const tier = influenceTier(region.playerShare);
  const leader = region.influence[0];
  const products = topProductPreferences(region.definition.id, 3);
  return `<article class="region-control-card" style="--country-color:${country.color};--country-soft:${country.colorSoft}">
    <div class="region-control-card__head">${countryCrest(country, { size: 'sm' })}<div><span class="eyebrow">${escapeHtml(country.shortName)} · ${region.definition.contested ? '争议区 · 战争归属' : escapeHtml(region.definition.type.toUpperCase())}</span><h3>${escapeHtml(region.definition.name)}</h3><p>${escapeHtml(region.definition.capital)} · ${escapeHtml(region.definition.tagline)}</p></div><span class="influence-tier influence-tier--${tier.tone}">${escapeHtml(tier.label)}</span></div>
    <div class="region-control-card__metrics"><div><span>区域 GDP</span><strong>${formatMoney(region.state.gdp * 1000, { decimals: 1 })}</strong></div><div><span>人口</span><strong>${formatPopulation(region.state.population)}</strong></div><div><span>就业</span><strong>${formatNumber(region.state.labor?.employed ?? 0, 1)}M</strong></div><div><span>基础设施</span><strong>${formatNumber(region.state.infrastructure, 0)}</strong></div></div>
    <div class="region-control-card__influence"><div class="region-control-card__share"><span>你的市场份额</span><strong>${formatPercent(region.playerShare, 1)}</strong>${progress(Math.min(1, region.playerShare / 0.35), { tone: 'gold' })}</div><div class="region-control-card__leader"><span>区域领先</span>${leader ? `${groupAvatar(leader.group, 'tiny')}<strong>${escapeHtml(leader.group.name)}</strong><em>${formatPercent(leader.share, 1)}</em>` : '<span class="muted">暂无</span>'}</div></div>
    <div class="region-control-card__opps">${region.opportunities.slice(0, 3).map((entry) => `<span><i style="background:${entry.industry.color}"></i>${escapeHtml(entry.industry.shortName)} <b>${formatNumber(entry.gap, 2)}×</b></span>`).join('')}</div>
    <div class="region-product-prefs"><span class="eyebrow">LOCAL TASTE</span>${products.map((product) => `<span style="--product-color:${product.color}"><i></i>${escapeHtml(product.name)} <b>${formatNumber(product.preference, 2)}×</b></span>`).join('')}</div>
    <div class="region-control-card__actions"><button class="button button--small button--ghost" data-action="open-region" data-region-id="${region.definition.id}">档案</button><button class="button button--small button--outline" data-action="open-region-invest" data-region-id="${region.definition.id}">${icon('land', { size: 12 })} 公共投资</button><button class="button button--small button--primary" data-action="quick-build" data-country-id="${region.state.countryId}" data-region-id="${region.definition.id}" data-industry-id="${region.opportunities[0]?.industry.id ?? 'advanced'}">建企</button></div>
  </article>`;
}

export function renderRegions(state, ui) {
  const filters = { country: 'all', sort: 'influence', ...(ui.regionFilters ?? {}) };
  const regions = REGIONS.map((definition) => regionSummary(state, definition.id)).filter(Boolean)
    .filter((region) => filters.country === 'all' || region.state.countryId === filters.country)
    .sort((a, b) => {
      if (filters.sort === 'gdp') return b.state.gdp - a.state.gdp;
      if (filters.sort === 'infrastructure') return b.state.infrastructure - a.state.infrastructure;
      if (filters.sort === 'opportunity') return (b.opportunities[0]?.gap ?? 0) - (a.opportunities[0]?.gap ?? 0);
      return b.playerShare - a.playerShare;
    });
  const totalGdp = regions.reduce((total, item) => total + item.state.gdp, 0);
  const playerRegions = regions.filter((item) => item.playerShare > 0.01);
  return `<div class="view view--regions">
    <header class="page-head"><div><span class="eyebrow">REGIONAL CONTROL · ${REGIONS.length} ECONOMIES</span><h1>区域控制</h1><p>用销售、就业、供应链与公共投资赢得区域影响力。企业数量不是控制力，真实的商业份额才是。</p></div><div class="page-head__meta"><span class="page-stat"><small>业务覆盖</small><strong>${playerRegions.length} / ${regions.length} 区</strong></span><span class="page-stat"><small>强影响力</small><strong>${regions.filter((item) => item.playerShare >= 0.2).length} 区</strong></span></div></header>
    <div class="region-command-strip"><div><span>覆盖区域 GDP</span><strong>${formatMoney(totalGdp * 1000, { decimals: 1 })}</strong></div><div><span>区域平均份额</span><strong>${formatPercent(regions.length ? regions.reduce((total, item) => total + item.playerShare, 0) / regions.length : 0, 1)}</strong></div><div><span>区域领先</span><strong>${regions.filter((item) => item.playerRank === 1).length} 区</strong></div><div><span>公共投资</span><strong>${formatMoney(regions.reduce((total, item) => total + (item.playerInvestment?.infrastructure ?? 0) + (item.playerInvestment?.training ?? 0), 0))}</strong></div><div><span>区域数量</span><strong>${regions.length}</strong></div></div>
    <div class="region-filterbar"><div class="region-filterbar__countries">${['all', ...COUNTRIES.map((country) => country.id)].map((id) => `<button class="region-filter ${filters.country === id ? 'is-active' : ''}" data-action="region-filter" data-country="${id}">${id === 'all' ? '全部区域' : escapeHtml(COUNTRY_BY_ID[id]?.shortName ?? id)}</button>`).join('')}</div><label class="filter-select"><span>排序</span><select class="select select--compact" data-region-sort><option value="influence" ${filters.sort === 'influence' ? 'selected' : ''}>按你的份额</option><option value="gdp" ${filters.sort === 'gdp' ? 'selected' : ''}>按区域 GDP</option><option value="infrastructure" ${filters.sort === 'infrastructure' ? 'selected' : ''}>按基础设施</option><option value="opportunity" ${filters.sort === 'opportunity' ? 'selected' : ''}>按机会缺口</option></select></label></div>
    ${regions.length ? `<div class="region-control-grid">${regions.map((region) => controlCard(state, region)).join('')}</div>` : emptyState('没有符合条件的区域', '换一个国家或排序方式。', 'world')}
  </div>`;
}
