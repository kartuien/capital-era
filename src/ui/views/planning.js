/**
 * 集团战略：未来一年的目标、产业优先级与执行偏差。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { playerSnapshot } from '../../sim/selectors.js';
import { strategyPlanProgress } from '../../sim/strategyPlan.js';
import { emptyState, icon, progress } from '../components.js';
import { countryCrest } from '../branding.js';

function formatTarget(item) {
  if (item.unit === 'money') return formatMoney(item.target);
  if (item.unit === 'percent') return formatPercent(item.target, 1);
  return formatNumber(item.target, 0);
}

function formatActual(item) {
  if (item.unit === 'money') return formatMoney(item.actual);
  if (item.unit === 'percent') return formatPercent(item.actual, 1);
  return formatNumber(item.actual, 0);
}

function statusLabel(status) {
  return status === 'on-track' ? '达标' : status === 'watch' ? '观察' : '偏离';
}

export function renderStrategy(state) {
  const player = playerSnapshot(state);
  const overview = strategyPlanProgress(state);
  if (!overview) return emptyState('战略计划尚未初始化', '读取或开始一局游戏后，计划会自动建立。', 'target');
  const { plan, actual, items } = overview;
  const onTrack = items.filter((item) => item.status === 'on-track').length;
  const offTrack = items.filter((item) => item.status === 'off-track').length;
  const priorityIndustries = (plan.priorities?.industries ?? []).map((id) => INDUSTRY_BY_ID[id]).filter(Boolean);
  const priorityCountries = (plan.priorities?.countries ?? []).map((id) => COUNTRY_BY_ID[id]).filter(Boolean);
  return `<div class="view view--planning">
    <header class="page-head">
      <div><span class="eyebrow">GROUP STRATEGY · ${plan.year} PLAN</span><h1>集团战略</h1><p>把“想成为什么”拆成未来一年的目标、产业优先级和区域扩张路线，然后用实际经营结果校正。</p></div>
      <div class="page-head__actions"><button class="button button--ghost button--small" data-action="open-strategy">${icon('sliders', { size: 14 })} 调整姿态</button><button class="button button--primary button--small" data-action="open-strategy-plan">${icon('sliders', { size: 14 })} 编辑年度计划</button></div>
    </header>
    <section class="plan-hero">
      <div class="plan-hero__copy"><span class="eyebrow">MANDATE · ${plan.year} — ${plan.year + (plan.horizonYears ?? 1)}</span><h2>${escapeHtml(plan.notes || '让集团在核心产业获得可持续现金流，并向相邻区域扩张。')}</h2><p>实际经营由企业和自动化执行；战略计划负责校准方向、节奏与风险边界。</p></div>
      <div class="plan-hero__score"><span>计划完成度</span><strong>${Math.round((onTrack / Math.max(1, items.length)) * 100)}<small>%</small></strong>${progress(onTrack / Math.max(1, items.length), { tone: 'gold' })}<div>${onTrack} 项达标 · ${offTrack} 项偏离</div></div>
    </section>
    <div class="plan-kpi-strip">
      <div><span>集团净值</span><strong>${formatMoney(player.netWorth)}</strong><small>目标 ${formatMoney(plan.targets.netWorth)}</small></div>
      <div><span>年化营收</span><strong>${formatMoney(player.annualizedRevenue)}</strong><small>目标 ${formatMoney(plan.targets.revenue)}</small></div>
      <div><span>年化利润</span><strong class="${player.annualizedProfit >= 0 ? 'positive' : 'negative'}">${formatMoney(player.annualizedProfit)}</strong><small>目标 ${formatMoney(plan.targets.profit)}</small></div>
      <div><span>现金 / 资产</span><strong>${formatPercent(actual.cashRatio, 1)}</strong><small>政策下限 ${formatPercent(plan.cashReservePolicy, 0)}</small></div>
      <div><span>负债 / 估值</span><strong>${formatPercent(actual.debtRatio, 1)}</strong><small>目标 ${formatPercent(plan.targets.debtRatio, 0)}</small></div>
    </div>
    <div class="plan-main-grid">
      <section class="panel plan-targets-panel"><div class="panel-head"><div><span class="eyebrow">TARGETS & VARIANCE</span><h2>目标执行进度</h2></div><span class="panel-head__meta">每月自动核对 · 不是硬性 KPI</span></div><div class="plan-target-list">${items.map((item) => `<div class="plan-target-row ${item.status}">
        <div class="plan-target-row__name"><strong>${escapeHtml(item.label)}</strong><small>${item.status === 'off-track' ? `距目标 ${formatNumber(Math.abs(item.variance), 1)}` : `目标 ${formatTarget(item)}`}</small></div>
        <div class="plan-target-row__bar">${progress(Math.min(1, item.progress), { tone: item.status === 'on-track' ? 'green' : item.status === 'watch' ? 'gold' : 'red' })}<span>${Math.round(item.progress * 100)}%</span></div>
        <div class="plan-target-row__numbers"><strong>${formatActual(item)}</strong><small>/ ${formatTarget(item)}</small></div>
        <span class="plan-status plan-status--${item.status}">${statusLabel(item.status)}</span>
      </div>`).join('')}</div></section>
      <aside class="plan-side">
        <section class="panel"><div class="panel-head"><div><span class="eyebrow">PRIORITY SECTORS</span><h2>产业布局</h2></div></div><div class="plan-priority-list">${priorityIndustries.length ? priorityIndustries.map((industry) => `<div class="plan-priority"><span class="industry-dot" style="background:${industry.color}"></span><span><strong>${escapeHtml(industry.name)}</strong><small>${escapeHtml(industry.tagline ?? '')}</small></span><em>${formatMoney(player.companies.filter((company) => company.industryId === industry.id).reduce((total, company) => total + (company.monthly?.revenue ?? 0), 0))}<small>/月</small></em></div>`).join('') : '<p class="muted">还没有设置产业优先级。</p>'}</div></section>
        <section class="panel"><div class="panel-head"><div><span class="eyebrow">GEOGRAPHIC FOCUS</span><h2>海外与区域</h2></div></div><div class="plan-country-list">${priorityCountries.length ? priorityCountries.map((country) => `<div class="plan-country"><span>${countryCrest(country, { size: 'xs' })}<strong>${escapeHtml(country.shortName)}</strong></span><small>${formatPercent(player.companyCount ? player.companies.filter((company) => company.countryId === country.id).length / player.companyCount : 0, 0)} 企业占比</small></div>`).join('') : '<p class="muted">默认聚焦总部国家。</p>'}<div class="plan-expansion">扩张路线：<strong>${plan.priorities?.expansion === 'global' ? '全球布局' : plan.priorities?.expansion === 'regional' ? '区域深耕' : '本土优先'}</strong></div></div></section>
      </aside>
    </div>
    <section class="panel plan-deviation-panel"><div class="panel-head"><div><span class="eyebrow">EXECUTION REVIEW</span><h2>实际结果与偏差</h2></div><button class="text-button" data-action="open-strategy-plan">修改计划 ${icon('arrowRight', { size: 12 })}</button></div><div class="deviation-grid">${items.filter((item) => item.status !== 'on-track').map((item) => `<div class="deviation-card"><span class="deviation-card__icon">${icon(item.status === 'off-track' ? 'alert' : 'info', { size: 15 })}</span><div><strong>${escapeHtml(item.label)}</strong><p>${item.status === 'off-track' ? `当前 ${formatActual(item)}，与目标 ${formatTarget(item)} 存在偏差。检查定价、产能、负债或自动化规则。` : '已接近目标，继续观察下一个月度结果。'}</p></div></div>`).join('') || '<p class="muted">所有核心目标均在计划轨道内。</p>'}</div></section>
  </div>`;
}
