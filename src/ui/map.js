/**
 * 架空商业世界棋盘。
 * 七国各自拥有三个经济区，以六边形区域表达；颜色来自真实状态数据。
 * 这是完全虚构的地图，不映射现实地理或政治边界。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import {
  HEX_RADIUS,
  MAP_VIEWBOX,
  VIRTUAL_CONTESTED,
  VIRTUAL_COUNTRIES,
  VIRTUAL_ISLANDS,
  VIRTUAL_OCEAN_LABELS,
  VIRTUAL_REGION_BY_ID,
  VIRTUAL_ROUTES,
} from '../data/virtualMap.js';
import { MAP_LAYERS, REGION_COLOR_BY_INDUSTRY } from '../data/branding.js';
import { escapeHtml, formatNumber, formatPercent } from '../core/format.js';
import { countryCrest } from './branding.js';

function layerPalette(layerId) {
  return MAP_LAYERS.find((layer) => layer.id === layerId) ?? MAP_LAYERS[0];
}

function dominantIndustry(region) {
  return Object.entries(region.industryBias ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'advanced';
}

function opportunityScore(region, state) {
  let best = 0;
  for (const [industryId, bias] of Object.entries(region.industryBias ?? {})) {
    const market = state.world.markets?.[`${region.countryId}:${industryId}`];
    if (!market) continue;
    const gap = market.supply > 0 ? market.demand / market.supply : 2;
    best = Math.max(best, gap * bias);
  }
  return best;
}

function regionMetric(state, region, layer, playerId) {
  if (layer === 'industry') {
    const industryId = dominantIndustry(region);
    return { value: region.industryBias?.[industryId] ?? 0, color: REGION_COLOR_BY_INDUSTRY[industryId] ?? '#8a7748', label: industryId.toUpperCase() };
  }
  if (layer === 'influence') {
    const value = region.influenceShare?.[playerId] ?? 0;
    return { value, percent: Math.min(1, value / 0.4), label: formatPercent(value, 1) };
  }
  if (layer === 'market') {
    const value = region.marketStats?.groupShare?.[playerId] ?? 0;
    return { value, percent: Math.min(1, value / 0.4), label: formatPercent(value, 1) };
  }
  if (layer === 'infrastructure') {
    const value = region.infrastructure ?? 0;
    return { value, percent: value / 100, label: formatNumber(value, 0) };
  }
  if (layer === 'opportunity') {
    const value = opportunityScore(region, state);
    return { value, percent: Math.min(1, value / 3), label: `${formatNumber(value, 2)}×` };
  }
  if (layer === 'population') {
    const value = region.population ?? 0;
    const max = Math.max(...Object.values(state.world.regions).map((item) => item.population ?? 0), 1);
    return { value, percent: Math.pow(value / max, 0.45), label: `${formatNumber(value, 0)}M` };
  }
  const value = region.gdp ?? 0;
  const max = Math.max(...Object.values(state.world.regions).map((item) => item.gdp ?? 0), 1);
  return { value, percent: Math.pow(value / max, 0.4), label: formatNumber(value, 0) };
}

function hexToRgb(hex) {
  const value = String(hex).replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  return { r: parseInt(full.slice(0, 2), 16) || 0, g: parseInt(full.slice(2, 4), 16) || 0, b: parseInt(full.slice(4, 6), 16) || 0 };
}

function mixColor(from, to, t) {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const ratio = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a.r + (b.r - a.r) * ratio)} ${Math.round(a.g + (b.g - a.g) * ratio)} ${Math.round(a.b + (b.b - a.b) * ratio)})`;
}

function regionFill(metric, layer) {
  if (layer === 'industry') return metric.color;
  const palette = layerPalette(layer).palette;
  const percent = Math.max(0, Math.min(1, metric.percent ?? 0));
  if (percent < 0.52) return mixColor(palette[0], palette[1], percent / 0.52);
  return mixColor(palette[1], palette[2], (percent - 0.52) / 0.48);
}

function hexPath(cx, cy, radius = HEX_RADIUS) {
  const points = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = ((60 * index - 90) * Math.PI) / 180;
    points.push(`${(cx + Math.cos(angle) * radius).toFixed(1)} ${(cy + Math.sin(angle) * radius).toFixed(1)}`);
  }
  return `M${points.join(' L')} Z`;
}

function contestedIslandMarkup(state, playerId, layer) {
  const dynamic = state.world.regions?.[VIRTUAL_CONTESTED.id];
  if (!dynamic) return '';
  const ownerId = dynamic.countryId ?? VIRTUAL_CONTESTED.initialOwnerId;
  const owner = COUNTRY_BY_ID[ownerId] ?? COUNTRY_BY_ID.zhuzhu;
  const metric = regionMetric(state, dynamic, layer, playerId);
  const fill = regionFill(metric, layer);
  const war = state.world.haoliyou;
  const active = Boolean(war?.active);
  const path = hexPath(VIRTUAL_CONTESTED.x, VIRTUAL_CONTESTED.y, VIRTUAL_CONTESTED.radius);
  return `<g class="map-hex-region map-hex-region--contested ${active ? 'is-at-war' : ''}" data-action="select-region" data-region-id="${VIRTUAL_CONTESTED.id}" data-country-id="${ownerId}" tabindex="0" role="button" style="--hex-fill:${fill};--country-color:${owner.color};--country-soft:${owner.soft}">
    <title>好丽友岛 · 争议区 · 当前由${owner.name}控制 · ${active ? '咕猪战争进行中' : '下一场战争倒计时'}</title>
    <path class="map-hex" d="${path}" />
    <path class="map-hex__inner" d="${hexPath(VIRTUAL_CONTESTED.x, VIRTUAL_CONTESTED.y, VIRTUAL_CONTESTED.radius - 4)}" />
    <text class="map-hex__index" x="${VIRTUAL_CONTESTED.x - 22}" y="${VIRTUAL_CONTESTED.y - 18}">WAR</text>
    <text class="map-hex__name" x="${VIRTUAL_CONTESTED.x}" y="${VIRTUAL_CONTESTED.y + 4}" text-anchor="middle">好丽友岛</text>
    <text class="map-hex__metric" x="${VIRTUAL_CONTESTED.x}" y="${VIRTUAL_CONTESTED.y + 22}" text-anchor="middle">${active ? '战争中' : owner.shortName}</text>
  </g>
  <g class="map-war-label" data-action="open-war" tabindex="0" role="button">
    <rect x="${VIRTUAL_CONTESTED.x - 52}" y="${VIRTUAL_CONTESTED.y + 41}" width="104" height="20" rx="2"/>
    <text x="${VIRTUAL_CONTESTED.x}" y="${VIRTUAL_CONTESTED.y + 55}" text-anchor="middle">${active ? '点击查看战局' : '咕猪战争'}</text>
  </g>`;
}

function countryBanner(country, selected) {
  const { label } = country;
  return `<g class="map-country-banner ${selected ? 'is-selected' : ''}" data-action="select-country" data-country-id="${country.id}" tabindex="0" role="button">
    <rect class="map-country-banner__plate" x="${label.x - 62}" y="${label.y - 17}" width="124" height="34" rx="3" />
    <circle class="map-country-banner__crest" cx="${label.x - 46}" cy="${label.y}" r="9" fill="${country.color}" />
    <text class="map-country-banner__emblem" x="${label.x - 46}" y="${label.y + 3}" text-anchor="middle">${escapeHtml(country.emblem)}</text>
    <text class="map-country-banner__name" x="${label.x + 13}" y="${label.y + 4}" text-anchor="middle">${escapeHtml(country.name)}</text>
    <text class="map-country-banner__sub" x="${label.x + 13}" y="${label.y + 13}" text-anchor="middle">${escapeHtml(country.shortName)} · 3 REGIONS</text>
  </g>`;
}

function regionHexMarkup(state, country, region, layer, playerId, selectedCountryId, selectedRegionId) {
  const dynamic = state.world.regions[region.id] ?? region;
  const metric = regionMetric(state, dynamic, layer, playerId);
  const fill = regionFill(metric, layer);
  const selected = selectedRegionId === region.id;
  const inSelectedCountry = selectedCountryId === country.id;
  const share = dynamic.influenceShare?.[playerId] ?? 0;
  const index = country.regions.findIndex((item) => item.id === region.id) + 1;
  const path = hexPath(region.x, region.y);
  return `<g class="map-hex-region ${selected ? 'is-selected' : ''} ${inSelectedCountry ? 'in-selected-country' : ''} ${share > 0.02 ? 'has-player' : ''}"
    data-action="select-region" data-region-id="${region.id}" data-country-id="${country.id}" tabindex="0" role="button"
    aria-label="${escapeHtml(region.name)}" style="--hex-fill:${fill};--country-color:${country.color};--country-soft:${country.soft}">
    <title>${escapeHtml(country.name)} · ${escapeHtml(region.name)} · ${layerPalette(layer).label} ${metric.label}</title>
    <path class="map-hex" d="${path}" />
    <path class="map-hex__inner" d="${hexPath(region.x, region.y, HEX_RADIUS - 5)}" />
    <text class="map-hex__index" x="${region.x - 38}" y="${region.y - 36}">${String(index).padStart(2, '0')}</text>
    <text class="map-hex__code" x="${region.x + 38}" y="${region.y - 36}" text-anchor="end">${escapeHtml(region.code)}</text>
    <text class="map-hex__name" x="${region.x}" y="${region.y + 4}" text-anchor="middle">${escapeHtml(region.name)}</text>
    <text class="map-hex__metric" x="${region.x}" y="${region.y + 23}" text-anchor="middle">${escapeHtml(metric.label)}</text>
    ${share > 0.02 ? `<circle class="map-hex__presence" cx="${region.x}" cy="${region.y + 42}" r="2.2" />` : ''}
  </g>`;
}

export function renderWorldMap(state, options = {}) {
  const {
    selectedCountryId = null,
    selectedRegionId = null,
    className = '',
    interactive = true,
    showLabels = true,
    layer = 'gdp',
  } = options;
  const playerId = state.player?.groupId;
  const routes = VIRTUAL_ROUTES.map((route) => `<path class="map-route" d="${route.path}" data-route="${route.id}"><title>${escapeHtml(route.label)}</title></path>`).join('');
  const countries = VIRTUAL_COUNTRIES.map((country) => {
    const selected = selectedCountryId === country.id;
    const dimmed = selectedCountryId && !selected;
    return `<g class="map-country ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" style="--country-color:${country.color};--country-soft:${country.soft}">
      <ellipse class="map-country__cluster-halo" cx="${country.cluster.x}" cy="${country.cluster.y}" rx="158" ry="142" />
      ${country.regions.map((region) => regionHexMarkup(state, country, region, layer, playerId, selectedCountryId, selectedRegionId)).join('')}
      ${showLabels ? countryBanner(country, selected) : ''}
    </g>`;
  }).join('');
  const oceanLabels = VIRTUAL_OCEAN_LABELS.map((label) => `<text class="map-ocean-title ${label.text.length > 24 ? 'map-ocean-title--small' : ''}" x="${label.x}" y="${label.y}">${escapeHtml(label.text)}</text>`).join('');
  const islands = VIRTUAL_ISLANDS.map((path) => `<path class="map-islet" d="${path}"/>`).join('');
  return `<div class="ce-map ce-map--virtual ce-map--${layer} ${className}">
    <svg viewBox="0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}" class="ce-map__svg" role="img" aria-label="七国二十一个经济区的虚构商业世界地图">
      <defs>
        <linearGradient id="map-ocean-base" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#082121" />
          <stop offset="44%" stop-color="#143633" />
          <stop offset="100%" stop-color="#071a1b" />
        </linearGradient>
        <radialGradient id="map-ocean-glow" cx="48%" cy="38%" r="66%">
          <stop offset="0%" stop-color="#6fa799" stop-opacity=".22" />
          <stop offset="70%" stop-color="#c8b589" stop-opacity="0" />
        </radialGradient>
        <pattern id="map-grid-pattern" width="70" height="70" patternUnits="userSpaceOnUse">
          <path d="M70 0H0V70" fill="none" stroke="rgba(189,218,206,.08)" stroke-width=".7"/>
        </pattern>
      </defs>
      <rect width="${MAP_VIEWBOX.width}" height="${MAP_VIEWBOX.height}" fill="url(#map-ocean-base)"/>
      <rect width="${MAP_VIEWBOX.width}" height="${MAP_VIEWBOX.height}" fill="url(#map-ocean-glow)"/>
      <rect width="${MAP_VIEWBOX.width}" height="${MAP_VIEWBOX.height}" fill="url(#map-grid-pattern)" opacity=".9"/>
      <g class="map-graticule">
        ${Array.from({ length: 9 }, (_, index) => `<line x1="${index * 150}" y1="0" x2="${index * 150}" y2="${MAP_VIEWBOX.height}"/>`).join('')}
        ${Array.from({ length: 6 }, (_, index) => `<line x1="0" y1="${index * 140}" x2="${MAP_VIEWBOX.width}" y2="${index * 140}"/>`).join('')}
      </g>
      <g class="map-graticule-labels">
        <text x="24" y="80">60°N</text>
        <text x="24" y="300">30°N</text>
        <text x="24" y="520">0°</text>
        <text x="1050" y="700">120°E</text>
      </g>
      <g class="map-islets">${islands}</g>
      ${oceanLabels}
      <g class="map-routes">${routes}</g>
      <g class="map-countries map-countries--virtual">${countries}</g>
      ${contestedIslandMarkup(state, playerId, layer)}
      <g class="map-compass" transform="translate(100 675)">
        <circle r="42"/>
        <path d="M0 -30 10 0 0 30 -10 0Z"/>
        <path d="M-30 0H30M0 -30V30" class="map-compass__hair"/>
        <text y="-48">N</text>
      </g>
    </svg>
    <div class="ce-map__stamp"><span>${escapeHtml(layerPalette(layer).short)}</span><small>${state.clock.year} · VIRTUAL ATLAS · ${state.world.haoliyou?.active ? 'WAR' : '22 REGIONS'}</small></div>
    <div class="ce-map__scale"><span></span><small>架空商业世界 · 六边形经济区 · 区域颜色为真实数据</small></div>
  </div>`;
}

export function countryMarkerBadge(country) {
  if (!country) return '';
  return `<span class="map-country-badge" style="--country-color:${country.color}">${countryCrest(country, { size: 'xs' })} ${escapeHtml(country.shortName)}</span>`;
}

export function mapLegend(state, layer = 'gdp') {
  const config = layerPalette(layer);
  return `<div class="map-legend map-legend--layer">
    <span class="map-legend__scale"><i style="background:linear-gradient(90deg,${config.palette.join(',')})"></i><small>低</small><small>高</small></span>
    <span><i class="legend-dot legend-dot--player"></i>你的业务存在</span>
    <span><i class="legend-dot legend-dot--neutral"></i>其他集团</span>
    <span><i class="legend-line"></i>主要航运线</span>
  </div>`;
}

export function mapLayerDescription(layerId) {
  return layerPalette(layerId).description;
}
