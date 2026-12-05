/**
 * 事件：世界新闻时间线与临时经济冲击。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { formatGameDate } from '../../core/date.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
} from '../../core/format.js';
import { eventsView, globalSnapshot, getPlayerGroup, groupRank, playerSnapshot } from '../../sim/selectors.js';
import { activeEffectsOf } from '../../sim/events.js';
import { emptyState, icon, pill, progress } from '../components.js';
import { cycleDescription, cycleLabel, eventFilterOptions, eventMeta, severityLabel } from '../labels.js';
import { renderDecisionHistory, renderDecisionQueue } from './decisions.js';

function effectRemaining(state, effect) {
  return Math.max(0, Math.ceil((effect.untilTick - state.clock.tick) / 30));
}

function renderDailyBrief(state) {
  const unread = state.world.events.filter((event) => !event.read);
  const latest = unread.slice(0, 3);
  return `<section class="daily-brief">
    <div class="daily-brief__head"><span class="eyebrow">DAILY INTELLIGENCE BRIEF</span><strong>${formatGameDate(state.clock)}</strong><span>${unread.length} 条未读</span></div>
    <div class="daily-brief__items">${latest.length ? latest.map((event) => `<button data-action="open-event" data-event-id="${event.id}"><span class="daily-brief__dot"></span><span><strong>${escapeHtml(event.headline)}</strong><small>${escapeHtml(eventMeta(event.type).label)} · ${event.year}.${String(event.month).padStart(2, '0')}</small></span></button>`).join('') : '<span class="muted">今天没有新的重要情报。</span>'}</div>
  </section>`;
}

function changeValue(current, previous, formatter = (value) => formatMoney(value)) {
  const delta = (current ?? 0) - (previous ?? 0);
  return `<span class="${delta >= 0 ? 'positive' : 'negative'}">${delta >= 0 ? '+' : ''}${formatter(delta)}</span>`;
}

function renderMonthlyReport(state) {
  const player = playerSnapshot(state);
  const group = getPlayerGroup(state);
  const history = group?.history ?? [];
  const last = history.at(-1) ?? {};
  const previous = history.at(-2) ?? last;
  const rank = groupRank(state, group?.id);
  const companies = player.companies.slice().sort((a, b) => (b.monthly?.profit ?? 0) - (a.monthly?.profit ?? 0));
  const overseas = new Set(player.companies.flatMap((company) => company.footprint ?? []));
  const industryMap = new Map();
  for (const company of player.companies) {
    const entry = industryMap.get(company.industryId) ?? { revenue: 0, profit: 0, count: 0 };
    entry.revenue += company.monthly?.revenue ?? 0;
    entry.profit += company.monthly?.profit ?? 0;
    entry.count += 1;
    industryMap.set(company.industryId, entry);
  }
  const industries = [...industryMap.entries()].sort((a, b) => b[1].profit - a[1].profit);
  return `<section class="monthly-report">
    <div class="panel-head"><div><span class="eyebrow">MONTHLY OPERATING REPORT · ${state.clock.year}.${String(state.clock.month).padStart(2, '0')}</span><h2>月度经营报告</h2></div><span class="panel-head__meta">全球第 ${rank ?? '—'} 位 · ${player.companyCount} 家企业</span></div>
    <div class="monthly-report__metrics">
      <div><span>集团收入</span><strong>${formatMoney(player.revenue)}</strong><small>${changeValue(player.revenue, last.revenue ?? player.revenue)}</small></div>
      <div><span>总成本</span><strong>${formatMoney(group?.monthly?.costs ?? 0)}</strong><small>管理 + 利息 + 税费</small></div>
      <div><span>净利润</span><strong class="${player.profit >= 0 ? 'positive' : 'negative'}">${formatMoney(player.profit)}</strong><small>净利率 ${formatPercent(player.margin, 1)}</small></div>
      <div><span>资产变化</span><strong>${formatMoney(player.assets)}</strong><small>${changeValue(last.valuation ?? player.netWorth, previous.valuation ?? last.valuation)}</small></div>
      <div><span>负债变化</span><strong>${formatMoney(player.debt)}</strong><small>${changeValue(player.debt, previous.debt ?? player.debt)}</small></div>
      <div><span>海外业务</span><strong>${overseas.size} 国</strong><small>${player.companyCount} 家企业贡献</small></div>
    </div>
    <div class="monthly-report__body">
      <div class="monthly-report__companies"><span class="eyebrow">SUBSIDIARY RANKING</span>${companies.slice(0, 5).map((company, index) => `<div><span>${String(index + 1).padStart(2, '0')}</span><strong>${escapeHtml(company.name)}</strong><em class="${(company.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(company.monthly?.profit ?? 0)}</em><small>${formatPercent(company.monthly?.margin ?? 0, 1)}</small></div>`).join('') || '<p class="muted">暂无子公司。</p>'}</div>
      <div class="monthly-report__industries"><span class="eyebrow">INDUSTRY PERFORMANCE</span>${industries.slice(0, 5).map(([industryId, entry]) => `<div><strong>${escapeHtml(industryName(industryId))}</strong><span>${formatMoney(entry.revenue)} 营收</span><em class="${entry.profit >= 0 ? 'positive' : 'negative'}">${formatMoney(entry.profit)}</em></div>`).join('') || '<p class="muted">暂无产业数据。</p>'}</div>
      <div class="monthly-report__note"><span class="eyebrow">CHAIRMAN'S NOTE</span><p>${player.profit >= 0 ? '本月经营保持正现金流。把利润优先投入到能提高长期定价权的资产，而不是单纯扩大规模。' : '本月出现亏损。先检查成本、产能利用与债务利息，再考虑新的扩张计划。'}</p><button class="text-button" data-action="navigate" data-view="planning">核对年度计划 ${icon('arrowRight', { size: 12 })}</button></div>
    </div>
  </section>`;
}

function renderTimeline(state, ui) {
  const filter = ui.eventFilter ?? 'all';
  const events = eventsView(state, filter, 60);
  return `<div class="event-timeline">
    ${events.length
      ? events.map((event) => {
          const meta = eventMeta(event.type);
          return `<article class="event-card ${!event.read ? 'is-unread' : ''}" data-action="open-event" data-event-id="${event.id}">
            <div class="event-card__rail">
              <span class="event-card__icon event-card__icon--${meta.tone}">${icon(meta.icon, { size: 16 })}</span>
              <i></i>
            </div>
            <div class="event-card__body">
              <div class="event-card__meta">
                <span>${escapeHtml(formatEventDate(event))}</span>
                <span class="event-type">${escapeHtml(meta.label)}</span>
                ${event.severity !== 'info' ? pill(severityLabel(event.severity), event.severity === 'positive' ? 'positive' : event.severity === 'negative' ? 'negative' : event.severity === 'warning' ? 'warning' : 'neutral') : ''}
                ${!event.read ? '<i class="unread-dot"></i>' : ''}
              </div>
              <h3>${escapeHtml(event.headline)}</h3>
              <p>${escapeHtml(event.body)}</p>
              <div class="event-card__footer">
                <span class="event-tags">${(event.tags ?? []).map((tag) => `<em>${escapeHtml(tag)}</em>`).join('')}</span>
                ${event.companies?.length ? `<span class="event-related">${event.companies.slice(0, 2).map((company) => escapeHtml(company.name)).join(' · ')}</span>` : event.countries?.length ? `<span class="event-related">${event.countries.map((country) => escapeHtml(country.name)).join(' · ')}</span>` : ''}
              </div>
            </div>
          </article>`;
        }).join('')
      : emptyState('没有匹配的事件', '换一个筛选条件，或者推进时间等待世界发生变化。', 'events')}
  </div>`;
}

function formatEventDate(event) {
  return `${event.year} 年 ${event.month} 月${event.day ? ` ${event.day} 日` : ''}`;
}

function renderSidebar(state, global) {
  const effects = activeEffectsOf(state);
  const unread = state.world.events.filter((event) => !event.read).length;
  return `<aside class="events-side">
    <section class="panel event-world-state">
      <span class="eyebrow">WORLD NOW</span>
      <div class="event-world-state__cycle"><strong>${escapeHtml(cycleLabel(global.cycle))}</strong><span>市场信心 ${formatNumber(global.sentiment, 0)}</span></div>
      <p>${escapeHtml(cycleDescription(global.cycle))}</p>
      <div class="event-world-state__meter">
        <span>信用压力</span><strong>${formatPercent(global.creditStress, 1)}</strong>
        ${progress(global.creditStress, { tone: global.creditStress > 0.35 ? 'red' : 'gold' })}
      </div>
      <div class="event-world-state__stats">
        <span><small>活跃企业</small>${formatNumber(global.companyCount, 0)}</span>
        <span><small>未读情报</small>${unread}</span>
        <span><small>关键集团</small>${global.groupCount}</span>
      </div>
    </section>
    <section class="panel active-effects-panel">
      <div class="panel-head"><div><span class="eyebrow">ACTIVE EFFECTS</span><h2>正在影响世界</h2></div></div>
      ${effects.length
        ? `<div class="effects-list">${effects.map((effect) => `<div class="effect-card">
          <span class="effect-card__icon">${icon(effect.type === 'crisis' ? 'storm' : 'sparkle', { size: 15 })}</span>
          <div><strong>${escapeHtml(effect.label ?? effect.type)}</strong><small>${effect.industryId ? escapeHtml(industryName(effect.industryId)) : '宏观需求'} · 剩余 ${effectRemaining(state, effect)} 个月</small></div>
          <span class="effect-card__value">${effect.type === 'crisis' ? '↓' : '↑'} ${formatPercent(Math.abs((effect.demandMultiplier ?? effect.multiplier ?? 1) - 1), 1)}</span>
        </div>`).join('')}</div>`
        : `<p class="muted">目前没有临时产业冲击或宏观危机。</p>`}
    </section>
    <section class="panel event-rate-summary">
      <span class="eyebrow">WORLD TEMPO</span>
      <h2>事件设置</h2>
      <div class="tempo-small-list">
        ${Object.entries(state.config.eventRates ?? {}).slice(0, 6).map(([key, value]) => `<div><span>${escapeHtml(eventLabel(key))}</span><strong>×${Number(value).toFixed(1)}</strong></div>`).join('')}
      </div>
      <button class="text-button" data-action="navigate" data-view="archive">查看完整世界规则 ${icon('arrowRight', { size: 12 })}</button>
    </section>
  </aside>`;
}

function eventLabel(key) {
  const map = {
    techBreakthrough: '技术突破',
    bankruptcy: '企业破产',
    economicCrisis: '经济危机',
    industryBoom: '行业繁荣',
    corruption: '腐败事件',
    policyChange: '政策变化',
    tradeConflict: '贸易冲突',
    acquisition: '收购事件',
  };
  return map[key] ?? key;
}

function industryName(industryId) {
  const map = {
    energy: '能源', mining: '矿业', agriculture: '农业', food: '食品', advanced: '制造',
    technology: '科技', finance: '金融', logistics: '物流', consumer: '消费', pharma: '医药',
  };
  return map[industryId] ?? industryId;
}

export function renderEvents(state, ui) {
  const filter = ui.eventFilter ?? 'all';
  const unread = state.world.events.filter((event) => !event.read).length;
  const global = globalSnapshot(state);
  return `<div class="view view--events">
    <header class="page-head">
      <div>
        <span class="eyebrow">GLOBAL INTELLIGENCE · ${state.world.events.length} RECORDS</span>
        <h1>新闻与事件</h1>
        <p>新闻不是背景音：每一条情报背后都可能有一条价格曲线、一次资金流向或一个新竞争者。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>未读</small><strong>${unread}</strong></span>
        <button class="button button--outline button--small" data-action="mark-all-events-read" ${unread ? '' : 'disabled'}>${icon('check', { size: 14 })} 全部标为已读</button>
      </div>
    </header>
    ${renderDailyBrief(state)}
    <section class="panel events-decision-panel"><div class="panel-head"><div><span class="eyebrow">DECISION DESK · 待你拍板</span><h2>商业决策</h2></div><span class="panel-head__meta">选择会真实改变集团</span></div>${renderDecisionQueue(state, { limit: 2 })}${renderDecisionHistory(state)}</section>
    ${renderMonthlyReport(state)}
    <div class="events-layout">
      <div class="events-main">
        <div class="filter-bar">
          ${eventFilterOptions().map((option) => `<button class="filter-chip ${filter === option.id ? 'is-active' : ''}" data-action="filter-events" data-filter="${option.id}">${escapeHtml(option.label)}</button>`).join('')}
          <span class="filter-bar__date">${formatGameDate(state.clock)}</span>
        </div>
        ${renderTimeline(state, ui)}
      </div>
      ${renderSidebar(state, global)}
    </div>
  </div>`;
}
