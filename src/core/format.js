/**
 * 数字、金额与文本格式化工具。
 * 内部所有金额均以百万金元（M¤）为单位。
 */
const CURRENCY = '¤';

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(start, end, amount) {
  return start + (end - start) * amount;
}

export function sum(list, accessor = (item) => item) {
  return list.reduce((total, item) => total + (Number(accessor(item)) || 0), 0);
}

export function average(list, accessor = (item) => item) {
  return list.length ? sum(list, accessor) / list.length : 0;
}

export function roundTo(value, decimals = 0) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function formatMoney(value, options = {}) {
  const {
    compact = true,
    decimals = 2,
    sign = false,
    currency = CURRENCY,
    dashZero = false,
  } = options;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  if (dashZero && Math.abs(numeric) < 0.001) return '—';
  const prefix = sign && numeric > 0 ? '+' : numeric < 0 ? '-' : '';
  const abs = Math.abs(numeric);
  if (!compact) {
    return `${prefix}${currency}${abs.toLocaleString('zh-CN', {
      maximumFractionDigits: decimals,
      minimumFractionDigits: 0,
    })}M`;
  }
  if (abs >= 1_000_000) return `${prefix}${currency}${(abs / 1_000_000).toFixed(2)}T`;
  if (abs >= 1000) return `${prefix}${currency}${(abs / 1000).toFixed(decimals)}B`;
  if (abs >= 100) return `${prefix}${currency}${abs.toFixed(1)}M`;
  if (abs >= 1) return `${prefix}${currency}${abs.toFixed(decimals)}M`;
  if (abs >= 0.01) return `${prefix}${currency}${(abs * 1000).toFixed(0)}K`;
  return `${prefix}${currency}${abs.toFixed(3)}M`;
}

export function formatMoneyExact(value) {
  const numeric = Number(value) || 0;
  const prefix = numeric < 0 ? '-' : '';
  return `${prefix}${CURRENCY}${Math.abs(numeric).toLocaleString('zh-CN', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  })}M`;
}

/** 将绝对人口（百万）格式化为中文人口单位。 */
export function formatPopulation(millions) {
  const value = Number(millions) || 0;
  if (value >= 100) return `${(value / 100).toFixed(2)} 亿`;
  if (value >= 1) return `${Math.round(value * 10) / 10} 百万`;
  return `${Math.round(value * 1000)} 万`;
}

export function formatNumber(value, decimals = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return numeric.toLocaleString('zh-CN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: 0,
  });
}

export function formatCompactNumber(value) {
  const numeric = Number(value) || 0;
  const abs = Math.abs(numeric);
  const prefix = numeric < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${prefix}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${prefix}${(abs / 1000).toFixed(1)}K`;
  return `${prefix}${abs.toFixed(0)}`;
}

/** 输入为比率，例如 0.123 => 12.3%。 */
export function formatPercent(value, decimals = 1, options = {}) {
  const { sign = false, fallback = '—' } = options;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  const prefix = sign && numeric > 0 ? '+' : '';
  return `${prefix}${(numeric * 100).toFixed(decimals)}%`;
}

/** 输入为已经乘 100 的百分比数字，例如 12.3 => 12.3%。 */
export function formatPercentNumber(value, decimals = 1, options = {}) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  const { sign = false } = options;
  const prefix = sign && numeric > 0 ? '+' : '';
  return `${prefix}${numeric.toFixed(decimals)}%`;
}

export function formatSignedPercent(value, decimals = 1) {
  return formatPercent(value, decimals, { sign: true });
}

export function formatDelta(value, decimals = 1) {
  const numeric = Number(value) || 0;
  const prefix = numeric > 0 ? '+' : '';
  return `${prefix}${numeric.toFixed(decimals)}%`;
}

export function formatIndex(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return numeric.toFixed(1);
}

export function formatRate(value, decimals = 2) {
  const numeric = Number(value) || 0;
  return `${(numeric * 100).toFixed(decimals)}%`;
}

export function formatDateParts({ year, month, day }) {
  return `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`;
}

export function formatDuration(years) {
  if (years >= 10) return `${years} 年`;
  if (years === 1) return '1 年';
  return `${Math.round(years * 12)} 个月`;
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return count === 1 ? singular : plural;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function truncate(text, length = 80) {
  const safe = String(text ?? '');
  if (safe.length <= length) return safe;
  return `${safe.slice(0, length).trim()}…`;
}

export function formatMetric(value, unit = '') {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Number(value).toFixed(1)}${unit}`;
}

export function secondsToLabel(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms < 1000) return '<1 秒';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} 分 ${seconds % 60} 秒`;
}

export function currencySymbol() {
  return CURRENCY;
}
