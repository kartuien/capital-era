/**
 * 品牌徽标渲染。所有徽标为原创 SVG，不依赖外部图片。
 */
import { COUNTRY_SYMBOL_PATHS, GROUP_SYMBOLS, GROUP_SYMBOL_PATHS, countryBrand } from '../data/branding.js';
import { COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { escapeHtml } from '../core/format.js';
import { icon } from './icons.js';

const SIZE_MAP = {
  xs: 20,
  sm: 28,
  md: 40,
  lg: 58,
  xl: 78,
};

function groupSymbolKey(group) {
  if (group?.brandSymbol && GROUP_SYMBOL_PATHS[group.brandSymbol]) return group.brandSymbol;
  const source = `${group?.id ?? ''}:${group?.styleId ?? ''}:${group?.name ?? ''}`;
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) hash = (hash * 31 + source.charCodeAt(index)) % 997;
  return GROUP_SYMBOLS[hash % GROUP_SYMBOLS.length];
}

function initials(name, fallback = 'CE') {
  const chinese = String(name ?? '').match(/[\u4e00-\u9fa5]/g) ?? [];
  if (chinese.length >= 2) return chinese.slice(0, 2).join('');
  if (chinese.length === 1) return chinese[0];
  return String(name ?? fallback).slice(0, 2).toUpperCase();
}

export function countryCrest(countryOrId, options = {}) {
  const country = typeof countryOrId === 'string' ? COUNTRY_BY_ID[countryOrId] : countryOrId;
  if (!country) return '';
  const brand = countryBrand(country.id);
  const { size = 'md', className = '', showCode = false, title = '' } = options;
  const pixels = SIZE_MAP[size] ?? SIZE_MAP.md;
  const symbol = COUNTRY_SYMBOL_PATHS[brand.symbol] ?? COUNTRY_SYMBOL_PATHS.gear;
  return `<span class="country-crest country-crest--${size} ${className}" style="--crest-accent:${brand.accent};--crest-deep:${brand.deep};--crest-light:${brand.light};--crest-size:${pixels}px" ${title ? `title="${escapeHtml(title || country.name)}"` : ''} aria-label="${escapeHtml(country.name)}">
    <svg viewBox="0 0 64 64" aria-hidden="true" class="country-crest__svg">
      <path class="country-crest__shield" d="M7 4h50v27c0 13.6-9.2 24.3-25 29C16.2 55.3 7 44.6 7 31V4Z"/>
      <path class="country-crest__inner" d="M11 8h42v22.6c0 11.1-7.5 20.3-21 24.5-13.5-4.2-21-13.4-21-24.5V8Z"/>
      <path class="country-crest__symbol" d="${symbol}" transform="translate(13 12) scale(1.58)"/>
      <path class="country-crest__line" d="M11 42h42M17 47h30"/>
      ${showCode ? `<text x="32" y="55.5" text-anchor="middle" class="country-crest__code">${escapeHtml(brand.monogram)}</text>` : ''}
    </svg>
  </span>`;
}

export function groupCrest(group, options = {}) {
  if (!group) return '';
  const { size = 'md', className = '', showName = false } = options;
  const pixels = SIZE_MAP[size] ?? SIZE_MAP.md;
  const country = COUNTRY_BY_ID[group.countryId];
  const brand = countryBrand(group.countryId);
  const symbolKey = groupSymbolKey(group);
  const symbol = GROUP_SYMBOL_PATHS[symbolKey] ?? GROUP_SYMBOL_PATHS.tower;
  const accent = group.color || brand.accent;
  const mono = group.emblem && group.emblem.length <= 2 ? group.emblem : initials(group.name);
  return `<span class="group-crest group-crest--${size} ${className}" style="--crest-accent:${accent};--crest-deep:${brand.deep};--crest-light:${brand.light};--crest-size:${pixels}px" aria-label="${escapeHtml(group.name)}">
    <svg viewBox="0 0 64 64" aria-hidden="true" class="group-crest__svg">
      <path class="group-crest__plate" d="M12 3h40l9 15-9 15H52v18H12V33H3L12 3Z"/>
      <path class="group-crest__edge" d="M16 7h32l7 11-7 11h-3v18H19V29h-3L9 18l7-11Z"/>
      <path class="group-crest__mark" d="${symbol}" transform="translate(19 7) scale(1.12)"/>
      <path class="group-crest__rule" d="M18 37h28"/>
      <text x="32" y="51" text-anchor="middle" class="group-crest__mono">${escapeHtml(mono)}</text>
    </svg>
    ${showName ? `<span class="group-crest__label">${escapeHtml(group.name)}</span>` : ''}
  </span>`;
}

export function companyLogo(company, options = {}) {
  if (!company) return '';
  const { size = 'md', className = '' } = options;
  const industry = INDUSTRY_BY_ID[company.industryId];
  const pixels = SIZE_MAP[size] ?? SIZE_MAP.md;
  return `<span class="company-logo company-logo--${size} ${className}" style="--logo-color:${industry?.color ?? 'var(--gold)'};--logo-size:${pixels}px" aria-label="${escapeHtml(company.name)}">
    <span class="company-logo__icon">${icon(industry?.icon ?? 'building', { size: Math.round(pixels * 0.44) })}</span>
    <span class="company-logo__mono">${escapeHtml(initials(company.name, 'CO'))}</span>
  </span>`;
}

export function countryMark(countryId) {
  const country = COUNTRY_BY_ID[countryId];
  if (!country) return '';
  return countryCrest(country, { size: 'xs', className: 'country-mark' });
}

export function groupSymbol(group) {
  const key = groupSymbolKey(group);
  return GROUP_SYMBOL_PATHS[key] ?? GROUP_SYMBOL_PATHS.tower;
}

export function brandName(group) {
  return group?.brandName ?? group?.name ?? '';
}
