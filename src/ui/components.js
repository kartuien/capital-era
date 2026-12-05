/**
 * 可组合 UI 片段。视图函数只拼接这些片段，不重复实现格式化与语义。
 */
import { icon, industryIcon } from './icons.js';
import { countryCrest, groupCrest } from './branding.js';
import {
  clamp,
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPopulation,
  formatSignedPercent,
} from '../core/format.js';

let chartCounter = 0;

export function toneClass(value, neutralThreshold = 0) {
  if (value > neutralThreshold) return 'positive';
  if (value < -neutralThreshold) return 'negative';
  return 'neutral';
}

export function delta(value, { percent = true, decimals = 1 } = {}) {
  const tone = toneClass(value);
  const symbol = value > 0 ? '↑' : value < 0 ? '↓' : '·';
  const text = percent ? formatSignedPercent(value, decimals) : formatNumber(value, decimals);
  return `<span class="delta ${tone}">${symbol} ${text}</span>`;
}

export function pill(text, tone = 'neutral', options = {}) {
  const { dot = false, className = '' } = options;
  return `<span class="pill pill--${tone} ${className}">${dot ? '<span class="pill__dot"></span>' : ''}${escapeHtml(text)}</span>`;
}

export function progress(value, options = {}) {
  const { tone = 'gold', className = '', label = null } = options;
  const pct = clamp(value, 0, 1) * 100;
  return `<div class="progress-wrap ${className}">
    <div class="progress"><span class="progress__fill progress__fill--${tone}" style="width:${pct.toFixed(1)}%"></span></div>
    ${label ? `<span class="progress__label">${escapeHtml(label)}</span>` : ''}
  </div>`;
}

export function sectionHeading(title, options = {}) {
  const { eyebrow = null, action = null, description = null, id = null } = options;
  return `<div class="section-heading" ${id ? `id="${escapeHtml(id)}"` : ''}>
    <div class="section-heading__copy">
      ${eyebrow ? `<span class="eyebrow">${escapeHtml(eyebrow)}</span>` : ''}
      <div class="section-heading__line">
        <h2>${escapeHtml(title)}</h2>
        ${action ?? ''}
      </div>
      ${description ? `<p>${escapeHtml(description)}</p>` : ''}
    </div>
  </div>`;
}

export function statCard({ label, value, meta = '', trend = null, iconName = null, variant = '' }) {
  return `<article class="stat-card ${variant ? `stat-card--${variant}` : ''}">
    <div class="stat-card__top">
      <span class="eyebrow">${escapeHtml(label)}</span>
      ${iconName ? `<span class="stat-card__icon">${icon(iconName, { size: 16 })}</span>` : ''}
    </div>
    <div class="stat-card__value">${value}</div>
    <div class="stat-card__meta">${trend ? delta(trend) : ''} ${meta}</div>
  </article>`;
}

export function metricLine(label, value, meta = '') {
  return `<div class="metric-line">
    <span>${escapeHtml(label)}</span>
    <strong>${value}</strong>
    ${meta ? `<small>${meta}</small>` : ''}
  </div>`;
}

export function emptyState(title, description, iconName = 'sparkle', action = '') {
  return `<div class="empty-state">
    <span class="empty-state__icon">${icon(iconName, { size: 26 })}</span>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(description)}</p>
    ${action}
  </div>`;
}

export function countryBadge(country, options = {}) {
  if (!country) return '';
  const { showName = true, small = false } = options;
  return `<span class="country-badge ${small ? 'country-badge--small' : ''}" style="--country-color:${country.color};--country-soft:${country.colorSoft}">
    ${countryCrest(country, { size: small ? 'xs' : 'sm' })}
    ${showName ? `<span class="country-badge__name">${escapeHtml(country.shortName)}</span>` : ''}
  </span>`;
}

export function groupAvatar(group, size = 'normal') {
  if (!group) return '';
  const crestSize = { tiny: 'xs', small: 'sm', normal: 'md', large: 'lg' }[size] ?? 'md';
  return `<span class="group-avatar group-avatar--${size}">
    ${groupCrest(group, { size: crestSize })}
  </span>`;
}

export function industryPill(industry, options = {}) {
  if (!industry) return '';
  return `<span class="industry-pill" style="--industry-color:${industry.color}">
    ${icon(industryIcon(industry.id), { size: 13 })}${options.short === false ? escapeHtml(industry.name) : escapeHtml(industry.shortName)}
  </span>`;
}

export function miniSparkline(series, options = {}) {
  const {
    width = 120,
    height = 34,
    color = 'currentColor',
    strokeWidth = 1.7,
    className = '',
    fill = true,
  } = options;
  const values = series.map((point) => (typeof point === 'number' ? point : point.y)).filter(Number.isFinite);
  if (values.length < 2) {
    return `<svg class="sparkline ${className}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><path d="M2 ${height / 2}H${width - 2}" stroke="${color}" stroke-opacity=".25" stroke-width="${strokeWidth}"/></svg>`;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const linePath = `M${points.join(' L')}`;
  const areaPath = `${linePath} L${width - pad},${height - pad} L${pad},${height - pad}Z`;
  return `<svg class="sparkline ${className}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    ${fill ? `<path d="${areaPath}" fill="${color}" opacity=".08"/>` : ''}
    <path d="${linePath}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function areaChart(series, options = {}) {
  const {
    width = 680,
    height = 240,
    color = 'var(--gold)',
    secondary = null,
    labels = true,
    className = 'area-chart',
    yFormatter = (value) => formatNumber(value, 0),
    emptyText = '还没有足够的历史数据',
  } = options;
  const values = series.map((point) => (typeof point === 'number' ? point : point.y));
  if (values.length < 2) {
    return `<div class="chart-empty">${escapeHtml(emptyText)}</div>`;
  }
  chartCounter += 1;
  const gradientId = `area-grad-${chartCounter}`;
  const allValues = secondary ? [...values, ...secondary.map((point) => point.y)] : values;
  const min = Math.min(...allValues);
  const max = Math.max(...allValues);
  const span = max - min || 1;
  const left = labels ? 54 : 8;
  const right = 12;
  const top = 14;
  const bottom = labels ? 28 : 8;
  const innerW = width - left - right;
  const innerH = height - top - bottom;
  const toPoints = (source) =>
    source.map((point, index) => {
      const x = left + (index / Math.max(1, source.length - 1)) * innerW;
      const y = top + innerH - ((point.y - min) / span) * innerH;
      return { ...point, x, y };
    });
  const primaryPoints = toPoints(series);
  const secondaryPoints = secondary ? toPoints(secondary) : [];
  const pathOf = (points) => `M${points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' L')}`;
  const primaryLine = pathOf(primaryPoints);
  const primaryArea = `${primaryLine} L${primaryPoints.at(-1).x.toFixed(1)},${top + innerH} L${left},${top + innerH}Z`;
  const secondaryLine = secondary ? pathOf(secondaryPoints) : '';
  const grid = [0, 0.33, 0.66, 1]
    .map((fraction) => {
      const y = top + innerH * fraction;
      const value = max - (max - min) * fraction;
      return `<g class="area-chart__grid">
        <line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" />
        ${labels ? `<text x="${left - 10}" y="${y + 4}" text-anchor="end">${escapeHtml(yFormatter(value))}</text>` : ''}
      </g>`;
    })
    .join('');
  const firstLabel = series[0]?.label ?? '';
  const middleLabel = series[Math.floor(series.length / 2)]?.label ?? '';
  const lastLabel = series.at(-1)?.label ?? '';
  return `<svg class="${className}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gradientId}" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity=".24"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${grid}
    <path d="${primaryArea}" fill="url(#${gradientId})"/>
    <path d="${primaryLine}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${secondary ? `<path d="${secondaryLine}" fill="none" stroke="${secondary.stroke ?? 'var(--ink-soft)'}" stroke-width="1.4" stroke-dasharray="4 4" opacity=".72"/>` : ''}
    ${primaryPoints.length ? `<circle cx="${primaryPoints.at(-1).x.toFixed(1)}" cy="${primaryPoints.at(-1).y.toFixed(1)}" r="3.4" fill="${color}" stroke="var(--surface)" stroke-width="2"/>` : ''}
    ${labels ? `<g class="area-chart__labels">
      <text x="${left}" y="${height - 7}" text-anchor="start">${escapeHtml(firstLabel)}</text>
      <text x="${left + innerW / 2}" y="${height - 7}" text-anchor="middle">${escapeHtml(middleLabel)}</text>
      <text x="${width - right}" y="${height - 7}" text-anchor="end">${escapeHtml(lastLabel)}</text>
    </g>` : ''}
  </svg>`;
}

export function barMeter({ value, max = 100, tone = 'gold', label = null, right = null }) {
  const pct = clamp(value / Math.max(1, max), 0, 1) * 100;
  return `<div class="bar-meter">
    ${label || right ? `<div class="bar-meter__head"><span>${escapeHtml(label ?? '')}</span><span>${right ?? ''}</span></div>` : ''}
    <div class="bar-meter__track"><span class="bar-meter__fill bar-meter__fill--${tone}" style="width:${pct.toFixed(1)}%"></span></div>
  </div>`;
}

export function tableShell(headers, rows, options = {}) {
  const { className = '', empty = '暂无数据', foot = '' } = options;
  return `<div class="table-wrap ${className}">
    <table class="data-table">
      <thead><tr>${headers.map((header) => `<th>${header}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.join('') : `<tr><td class="table-empty" colspan="${headers.length}">${escapeHtml(empty)}</td></tr>`}</tbody>
      ${foot ? `<tfoot>${foot}</tfoot>` : ''}
    </table>
  </div>`;
}

export function dropdown(label, options, selectedValue, attrs = '') {
  return `<label class="field">
    <span class="field__label">${escapeHtml(label)}</span>
    <select class="select" ${attrs}>
      ${options
        .map(
          (option) =>
            `<option value="${escapeHtml(option.value)}" ${String(option.value) === String(selectedValue) ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
        )
        .join('')}
    </select>
  </label>`;
}

export function numberInput(label, value, attrs = '') {
  return `<label class="field">
    <span class="field__label">${escapeHtml(label)}</span>
    <input class="input" type="number" value="${escapeHtml(value)}" ${attrs} />
  </label>`;
}

export function toastMarkup(toast) {
  const tone = toast.severity ?? 'info';
  return `<div class="toast toast--${tone}" data-toast-id="${escapeHtml(toast.id)}">
    <span class="toast__signal"></span>
    <div class="toast__copy">
      <strong>${escapeHtml(toast.headline)}</strong>
      <small>${escapeHtml(toast.source ?? '世界商业情报')}</small>
    </div>
    <button class="icon-button toast__close" data-action="dismiss-toast" data-toast-id="${escapeHtml(toast.id)}" aria-label="关闭提示">${icon('close', { size: 14 })}</button>
  </div>`;
}

export function skeletonMap() {
  return `<div class="map-skeleton"><span>世界地图加载中</span></div>`;
}

export function formatSignedMoney(value) {
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatMoney(value)}`;
}

export function companyMetric(company, key) {
  const value = company?.[key];
  if (key === 'revenue') return formatMoney(company?.monthly?.revenue ?? 0);
  if (key === 'profit') return formatMoney(company?.monthly?.profit ?? 0);
  if (key === 'margin') return formatPercent(company?.monthly?.margin ?? 0);
  return value;
}

export function compactMeta(label, value) {
  return `<span class="compact-meta"><span>${escapeHtml(label)}</span><strong>${value}</strong></span>`;
}

export function countryPulse(country, macro) {
  return `<span class="country-pulse">
    <span>${escapeHtml(country.emblem)}</span>
    <span>${formatNumber(macro?.consumerConfidence ?? 50, 0)} 信心</span>
  </span>`;
}

export function formatRange(value, suffix = '') {
  return `${formatNumber(value, 0)}${suffix}`;
}

export function humanDelta(value) {
  if (value > 0) return `上升 ${formatSignedPercent(value)}`;
  if (value < 0) return `下降 ${formatSignedPercent(Math.abs(value))}`;
  return '持平';
}

export function populationLabel(region) {
  return formatPopulation(region?.population ?? 0);
}

export function probabilityLabel(value) {
  return formatPercent(value, 0);
}

export function tinyBars(values, color = 'var(--gold)') {
  const max = Math.max(...values, 1);
  return `<span class="tiny-bars">${values
    .map((value) => `<i style="height:${Math.max(3, (value / max) * 100)}%;background:${color}"></i>`)
    .join('')}</span>`;
}

export function credibilityBars(value) {
  const total = 5;
  const filled = Math.round(clamp(value / 100, 0, 1) * total);
  return `<span class="cred-bars">${Array.from({ length: total }, (_, index) => `<i class="${index < filled ? 'filled' : ''}"></i>`).join('')}</span>`;
}

export function industrySwatch(industry) {
  return `<span class="industry-swatch" style="background:${industry.color}"></span>`;
}

export function divider(label = null) {
  return `<div class="divider">${label ? `<span>${escapeHtml(label)}</span>` : ''}</div>`;
}

export function kbd(text) {
  return `<kbd>${escapeHtml(text)}</kbd>`;
}

export { icon };
