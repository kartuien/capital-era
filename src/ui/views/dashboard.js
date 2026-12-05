/**
 * 总览：董事长每天打开的第一屏。
 * 目标：在 10 秒内回答“我的集团现在怎么样、世界在发生什么、
 * 我下一步应该看哪里”。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import { formatGameDate } from '../../core/date.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedPercent,
  formatPopulation,
} from '../../core/format.js';
import {
  allIndustrySummaries,
  allRegionSummaries,
  countrySummary,
  currentObjectiveList,
  getPlayerGroup,
  globalRanking,
  globalSnapshot,
  groupRank,
  newsTicker,
  opportunityList,
  playerNetWorthSeries,
  playerRankingNeighborhood,
  playerSnapshot,
  projectsView,
} from '../../sim/selectors.js';
import { boardStatus } from '../../sim/selectors.js';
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
import { automationOverview } from '../../sim/automation.js';
import { eventMeta, cycleLabel, cycleDescription } from '../labels.js';
import { renderWorldMap, mapLegend } from '../map.js';
import { countryCrest, groupCrest } from '../branding.js';
import { renderDecisionQueue } from './decisions.js';
import { renderWarPanel } from './haoliyou.js';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了，董事长。';
  if (hour < 11) return '早安，董事长。';
  if (hour < 14) return '午安，董事长。';
  if (hour < 19) return '下午好，董事长。';
  return '晚上好，董事长。';
}

function netWorthChange(player) {
  const history = player.history ?? [];
  if (history.length < 2) return player.stockChange ?? 0;
  const current = history.at(-1)?.valuation ?? player.netWorth;
  const previous = history.at(-2)?.valuation ?? current;
  return previous > 0 ? current / previous - 1 : 0;
}

function renderHero(state, player, global) {
  const change = netWorthChange(player);
  const board = boardStatus(state);
  const series = playerNetWorthSeries(state);
  const latestEvent = newsTicker(state, 1)[0];
  return `<section class="hero-console">
    <div class="hero-console__main">
      <div class="hero-console__topline">
        <span class="eyebrow">FAMILY HOLDINGS · ${escapeHtml(player.group.styleName)}</span>
        <span class="rank-chip">全球第 <strong>${player.rank ?? '—'}</strong> 位</span>
      </div>
      <div class="hero-console__headline">
        <div class="hero-networth">
          <span>集团净值</span>
          <strong>${formatMoney(player.netWorth)}</strong>
          <span class="hero-networth__delta ${change >= 0 ? 'positive' : 'negative'}">
            ${icon(change >= 0 ? 'arrowUp' : 'arrowDown', { size: 12 })}
            ${formatSignedPercent(change)} 本月
          </span>
        </div>
        <div class="hero-actions">
          <button class="button button--primary" data-action="open-build-company">${icon('plus', { size: 15 })} 新设企业</button>
          <button class="button button--outline" data-action="open-acquisition">${icon('merge', { size: 15 })} 寻找收购</button>
        </div>
      </div>
      <div class="hero-chart">
        <div class="hero-chart__labels"><span>净值轨迹</span><span>过去 9 个月</span></div>
        ${areaChart(series, {
          width: 760,
          height: 208,
          color: 'var(--gold)',
          yFormatter: (value) => formatMoney(value, { decimals: 1 }),
        })}
      </div>
      <div class="hero-facts">
        <div><span>集团现金</span><strong>${formatMoney(player.cash)}</strong><small>子公司 ${formatMoney(player.companyCash ?? 0)}</small></div>
        <div><span>年化营收</span><strong>${formatMoney(player.annualizedRevenue)}</strong></div>
        <div><span>年化利润</span><strong>${formatMoney(player.annualizedProfit)}</strong></div>
        <div><span>负债率</span><strong>${formatPercent(player.debtRatio, 1)}</strong></div>
        <div><span>旗下企业</span><strong>${player.companyCount} 家</strong></div>
      </div>
    </div>
    <aside class="hero-console__aside">
      <div class="world-gauge">
        <div class="world-gauge__top"><span class="eyebrow">WORLD CLIMATE</span><span class="live-indicator"><i></i> LIVE</span></div>
        <div class="world-gauge__body">
          <div class="gauge-ring" style="--gauge-value:${Math.round((global.sentiment / 100) * 360)}deg">
            <div><strong>${formatNumber(global.sentiment, 0)}</strong><span>市场信心</span></div>
          </div>
          <div class="world-gauge__copy">
            <h3>${escapeHtml(cycleLabel(global.cycle))}</h3>
            <p>${escapeHtml(cycleDescription(global.cycle))}</p>
            <span>综合指数 ${formatNumber(global.indexValue, 1)} ${changeTone(global.indexChange)}</span>
          </div>
        </div>
      </div>
      <div class="board-brief">
        <div class="board-brief__head">
          <span class="eyebrow">董事会简报</span>
          ${pill(board.label, board.tone === 'positive' ? 'positive' : board.tone === 'negative' ? 'negative' : board.tone === 'warning' ? 'warning' : 'neutral')}
        </div>
        <div class="board-brief__score">
          <strong>${formatNumber(player.boardConfidence, 0)}</strong><span>/ 100</span>
          <div class="board-brief__bar">${progress(player.boardConfidence / 100, { tone: 'gold' })}</div>
        </div>
        <p>${latestEvent ? escapeHtml(latestEvent.headline) : '世界安静，正是推进计划的好时候。'}</p>
        <button class="text-button" data-action="navigate" data-view="group">查看集团治理 ${icon('arrowRight', { size: 13 })}</button>
      </div>
    </aside>
  </section>`;
}

function changeTone(value) {
  const tone = value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';
  return `<span class="delta ${tone}">${value > 0 ? '↑' : value < 0 ? '↓' : '·'} ${formatSignedPercent(value)}</span>`;
}

function renderMetricStrip(player) {
  return `<div class="metric-grid">
    ${statCard({
      label: '可动用现金',
      value: formatMoney(player.cash),
      meta: `子公司 ${formatMoney(player.companyCash ?? 0)} · 并表 ${formatMoney(player.totalCash ?? player.cash)}`,
      iconName: 'bank',
    })}
    ${statCard({
      label: '年化营收',
      value: formatMoney(player.annualizedRevenue),
      meta: `月营收 ${formatMoney(player.revenue)}`,
      iconName: 'receipt',
    })}
    ${statCard({
      label: '年化经营利润',
      value: formatMoney(player.annualizedProfit),
      meta: `净利率 ${formatPercent(player.margin, 1)}`,
      trend: player.margin,
      iconName: 'trend',
    })}
    ${statCard({
      label: '区域影响力',
      value: `${player.regionsTop5} 区前五`,
      meta: `进入 ${player.regionsPresent} 个区域`,
      iconName: 'globe',
    })}
    ${statCard({
      label: '全球业务',
      value: `${player.marketCountries} 国`,
      meta: `完成 ${player.acquisitionCount} 次收购`,
      iconName: 'ship',
    })}
  </div>`;
}

function renderMapPanel(state, player) {
  const selectedCountryId = state.config.basic.hqCountryId;
  const selectedSummary = countrySummary(state, selectedCountryId);
  const countries = COUNTRIES.map((country) => {
    const summary = countrySummary(state, country.id);
    return `<button class="map-country-chip ${country.id === selectedCountryId ? 'is-active' : ''}" data-action="open-country" data-country-id="${country.id}">
      <span class="map-country-chip__emblem" style="--country-color:${country.color}">${countryCrest(country, { size: 'sm' })}</span>
      <span><strong>${escapeHtml(country.shortName)}</strong><small>${formatPopulation(summary?.population ?? 0)} · 影响力 ${formatPercent(summary?.playerInfluence ?? 0, 1)}</small></span>
    </button>`;
  }).join('');
  return `<section class="panel panel--map">
    <div class="panel-head">
      <div><span class="eyebrow">THE WORLD · 7 NATIONS</span><h2>商业势力图</h2></div>
      <button class="text-button" data-action="navigate" data-view="world">打开世界棋盘 ${icon('arrowRight', { size: 13 })}</button>
    </div>
    <div class="map-frame">
      ${renderWorldMap(state, { selectedCountryId, className: 'ce-map--dashboard' })}
      ${mapLegend()}
      <div class="map-corner-note">
        <span>总部</span>
        <strong>${escapeHtml(selectedSummary?.definition.name ?? '—')}</strong>
        <small>${escapeHtml(selectedSummary?.definition.archetype ?? '')}</small>
      </div>
    </div>
    <div class="map-country-strip">${countries}</div>
  </section>`;
}

function renderIntelligence(state) {
  const events = newsTicker(state, 5);
  return `<section class="panel panel--intel">
    <div class="panel-head">
      <div><span class="eyebrow">INTELLIGENCE DESK</span><h2>今日情报</h2></div>
      <button class="icon-button" data-action="navigate" data-view="events" aria-label="查看全部事件">${icon('arrowRight', { size: 16 })}</button>
    </div>
    <div class="intel-list">
      ${events.length ? events.map((event) => {
        const meta = eventMeta(event.type);
        return `<button class="intel-item" data-action="open-event" data-event-id="${event.id}">
          <span class="intel-item__icon tone-${event.severity}">${icon(meta.icon, { size: 15 })}</span>
          <span class="intel-item__copy">
            <small>${escapeHtml(meta.label)} · ${event.year}.${String(event.month).padStart(2, '0')}</small>
            <strong>${escapeHtml(event.headline)}</strong>
          </span>
          ${!event.read ? '<i class="unread-dot"></i>' : ''}
        </button>`;
      }).join('') : emptyState('世界暂时安静', '推进时间后，新的商业情报会出现在这里。', 'events')}
    </div>
    <div class="intel-footer">
      <span>${state.world.events.filter((event) => !event.read).length} 条未读</span>
      <button class="text-button" data-action="navigate" data-view="events">阅读全部 ${icon('arrowRight', { size: 12 })}</button>
    </div>
  </section>`;
}

function renderRanking(state) {
  const ranking = globalRanking(state, 6);
  const neighborhood = playerRankingNeighborhood(state, 1);
  return `<section class="panel panel--ranking">
    <div class="panel-head">
      <div><span class="eyebrow">CAPITAL LEAGUE</span><h2>全球集团排行</h2></div>
      <span class="panel-head__meta">按集团净值</span>
    </div>
    <div class="ranking-list">
      ${ranking.map((entry) => `<button class="ranking-row ${entry.group.isPlayer ? 'is-player' : ''}" data-action="open-group" data-group-id="${entry.group.id}">
        <span class="ranking-row__rank">${String(entry.rank).padStart(2, '0')}</span>
        ${groupAvatar(entry.group, 'small')}
        <span class="ranking-row__name"><strong>${escapeHtml(entry.group.name)}</strong><small>${escapeHtml(COUNTRY_BY_ID[entry.group.countryId]?.shortName ?? '')} · ${entry.companyCount} 家企业</small></span>
        <span class="ranking-row__value"><strong>${formatMoney(entry.group.valuation)}</strong>${entry.change ? `<small class="${entry.change > 0 ? 'positive' : 'negative'}">${formatSignedPercent(entry.change)}</small>` : ''}</span>
      </button>`).join('')}
    </div>
    ${neighborhood.length ? `<div class="ranking-you">
      <span class="eyebrow">你的位置</span>
      ${neighborhood.map((entry) => `<div class="ranking-you__row ${entry.group.isPlayer ? 'is-player' : ''}">
        <span>#${entry.rank}</span><strong>${escapeHtml(entry.group.name)}</strong><em>${formatMoney(entry.group.valuation)}</em>
      </div>`).join('')}
    </div>` : ''}
  </section>`;
}

function renderPortfolio(state, player) {
  const companies = player.companies.slice().sort((a, b) => (b.monthly?.revenue ?? 0) - (a.monthly?.revenue ?? 0)).slice(0, 5);
  return `<section class="panel panel--portfolio">
    <div class="panel-head">
      <div><span class="eyebrow">OPERATING PORTFOLIO</span><h2>核心企业</h2></div>
      <button class="text-button" data-action="navigate" data-view="companies">全部企业 ${icon('arrowRight', { size: 13 })}</button>
    </div>
    <div class="table-wrap">
      <table class="data-table data-table--compact">
        <thead><tr><th>企业</th><th>产业 / 地区</th><th class="num">月营收</th><th class="num">利润率</th><th class="num">产能利用</th><th class="num">估值</th></tr></thead>
        <tbody>
          ${companies.length ? companies.map((company) => {
            const industry = INDUSTRY_BY_ID[company.industryId];
            const country = COUNTRY_BY_ID[company.countryId];
            return `<tr class="is-clickable" data-action="open-company" data-company-id="${company.id}">
              <td><strong class="table-primary">${escapeHtml(company.name)}</strong><span class="table-secondary">${escapeHtml(company.personality ?? '')}</span></td>
              <td>${industryPill(industry)}<span class="table-secondary">${escapeHtml(country?.shortName ?? '')}</span></td>
              <td class="num">${formatMoney(company.monthly?.revenue ?? 0)}</td>
              <td class="num ${(company.monthly?.margin ?? 0) >= 0 ? 'positive' : 'negative'}">${formatPercent(company.monthly?.margin ?? 0, 1)}</td>
              <td class="num"><span class="util-cell">${progress(company.utilization ?? 0, { tone: company.utilization > 0.7 ? 'green' : 'gold' })}<em>${formatPercent(company.utilization ?? 0, 0)}</em></span></td>
              <td class="num">${formatMoney(company.valuation)}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="6">${emptyState('还没有企业', '先设立第一家公司，让家族开始转动资本。', 'building', '<button class="button button--small button--primary" data-action="open-build-company">新设企业</button>')}</td></tr>`}
        </tbody>
      </table>
    </div>
  </section>`;
}

const RANKING_METRICS = Object.freeze([
  { id: 'valuation', label: '集团估值', short: '估值', value: (group) => group.valuation ?? 0, format: formatMoney },
  { id: 'assets', label: '总资产', short: '资产', value: (group) => group.assets ?? 0, format: formatMoney },
  { id: 'profit', label: '当期利润', short: '利润', value: (group) => group.monthly?.profit ?? 0, format: formatMoney },
  { id: 'cash', label: '现金储备', short: '现金', value: (group) => group.cash ?? 0, format: formatMoney },
  { id: 'influence', label: '区域影响力', short: '影响力', value: (group) => group.metrics?.influence ?? 0, format: (value) => formatPercent(value, 1) },
  { id: 'companies', label: '旗下企业', short: '企业数', value: (group) => group.companyIds?.length ?? 0, format: (value) => `${formatNumber(value, 0)} 家` },
  { id: 'debt', label: '负债率（低者优先）', short: '低负债', value: (group) => (group.assets > 0 ? group.debt / group.assets : 1), format: (value) => formatPercent(value, 1), ascending: true },
]);

export function renderLeaderboard(state, ui = {}) {
  const activeId = RANKING_METRICS.some((metric) => metric.id === ui.rankingMetric) ? ui.rankingMetric : 'valuation';
  const metric = RANKING_METRICS.find((item) => item.id === activeId);
  const groups = Object.values(state.world.groups ?? {}).filter((group) => group.status !== 'bankrupt');
  const sorted = [...groups].sort((a, b) => metric.ascending ? metric.value(a) - metric.value(b) : metric.value(b) - metric.value(a));
  const playerRank = sorted.findIndex((group) => group.isPlayer) + 1;
  const rows = sorted.slice(0, 8);
  const renderRow = (group) => {
    const rank = sorted.findIndex((item) => item.id === group.id) + 1;
    const country = COUNTRY_BY_ID[group.countryId];
    const change = group.stockChange ?? 0;
    return `<button class="leaderboard-row ${group.isPlayer ? 'is-player' : ''}" data-action="open-group" data-group-id="${group.id}">
      <span class="leaderboard-rank">${rank <= 3 ? `<i>0${rank}</i>` : String(rank).padStart(2, '0')}</span>
      <span class="leaderboard-group"><span class="leaderboard-crest">${groupCrest(group, { size: 'xs' })}</span><strong>${escapeHtml(group.name)}</strong>${group.isPlayer ? pill('你', 'gold') : ''}</span>
      <span class="leaderboard-meta">${escapeHtml(country?.shortName ?? '')} · ${escapeHtml(group.styleName ?? '')}</span>
      <span class="leaderboard-value">${metric.format(metric.value(group))}</span>
      <span class="leaderboard-change ${change > 0 ? 'positive' : change < 0 ? 'negative' : ''}">${change > 0 ? '+' : ''}${formatPercent(change, 1)}</span>
    </button>`;
  };
  return `<section class="panel global-leaderboard">
    <div class="panel-head"><div><span class="eyebrow">GLOBAL LEADERBOARD · ${groups.length} GROUPS</span><h2>全球集团排行榜</h2></div><div class="leaderboard-tabs">${RANKING_METRICS.map((item) => `<button class="${item.id === activeId ? 'is-active' : ''}" data-action="ranking-metric" data-metric="${item.id}">${escapeHtml(item.short)}</button>`).join('')}</div></div>
    <div class="leaderboard-summary"><span>${escapeHtml(metric.label)}</span><strong>${playerRank > 0 ? `你的排名 #${playerRank} / ${groups.length}` : '尚未进入排行榜'}</strong><small>数据实时取自所有集团的经营状态</small></div>
    <div class="leaderboard-table">
      <div class="leaderboard-row leaderboard-row--head"><span>#</span><span>集团</span><span>国家 / 风格</span><span class="num">${escapeHtml(metric.label)}</span><span>趋势</span></div>
      ${rows.map((group) => renderRow(group)).join('')}
      ${playerRank > rows.length ? `<div class="leaderboard-your-row"><span>你的位置</span>${renderRow(sorted[playerRank - 1])}</div>` : ''}
    </div>
  </section>`;
}

function renderAssetStructure(state, player) {
  const bondValue = (state.player.holdings?.bonds ?? []).reduce((total, holding) => total + (holding.faceValue ?? 0), 0);
  const propertyValue = (state.player.holdings?.realEstate ?? []).reduce((total, holding) => total + (holding.currentValue ?? 0), 0);
  const companyValue = player.group.marketValueOfCompanies ?? 0;
  const portfolio = player.group.portfolioValue ?? 0;
  const total = Math.max(1, companyValue + player.cash + propertyValue + bondValue + portfolio);
  const rows = [
    ['企业资产', companyValue, 'var(--forest)'],
    ['现金与存款', player.cash, 'var(--gold)'],
    ['物业', propertyValue, 'var(--copper)'],
    ['债券', bondValue, 'var(--terminal-cyan)'],
    ['少数股权', portfolio, 'var(--sage)'],
  ];
  return `<section class="panel dashboard-assets">
    <div class="panel-head"><div><span class="eyebrow">BALANCE SHEET · COMPOSITION</span><h2>集团资产结构</h2></div><button class="text-button" data-action="navigate" data-view="finance">资本明细 ${icon('arrowRight', { size: 12 })}</button></div>
    <div class="asset-structure">
      <div class="asset-structure__bar">${rows.map(([label, value, color]) => `<span style="width:${(value / total) * 100}%;background:${color}" title="${escapeHtml(label)} ${formatPercent(value / total, 1)}"></span>`).join('')}</div>
      <div class="asset-structure__rows">${rows.map(([label, value, color]) => `<div><i style="background:${color}"></i><span>${label}</span><strong>${formatMoney(value)}</strong><small>${formatPercent(value / total, 1)}</small></div>`).join('')}</div>
      <div class="asset-structure__liabilities"><span>总资产 <strong>${formatMoney(player.assets)}</strong></span><span>总负债 <strong>${formatMoney(player.liabilities)}</strong></span><span>净值 <strong>${formatMoney(player.netWorth)}</strong></span></div>
    </div>
  </section>`;
}

function renderApprovalQueue(state) {
  const automation = automationOverview(state);
  const pending = automation?.pendingRecommendations ?? [];
  const motions = state.player.board?.motions ?? [];
  return `<section class="panel dashboard-approvals">
    <div class="panel-head"><div><span class="eyebrow">WAITING FOR YOU</span><h2>待审批与近期决议</h2></div><div class="relation-actions"><button class="text-button" data-action="navigate" data-view="strategy">自动化</button><button class="text-button" data-action="navigate" data-view="board">董事会</button></div></div>
    ${pending.length ? `<div class="dashboard-approval-list">${pending.slice(0, 3).map((item) => `<div><span class="eyebrow">${escapeHtml(item.ruleName ?? '自动建议')}</span><strong>${escapeHtml(item.title)}</strong><small>${formatMoney(item.amount ?? 0)} · ${escapeHtml(item.summary ?? '')}</small></div>`).join('')}</div>` : `<div class="dashboard-empty-approval">${icon('check', { size: 15 })}<span>今天没有新的待审批事项。</span></div>`}
    ${motions.length ? `<div class="dashboard-motion-mini">${motions.slice(0, 2).map((motion) => `<div><span>${motion.year}.${String(motion.month).padStart(2, '0')}</span><strong>${escapeHtml(motion.title)}</strong><em class="${motion.approved ? 'positive' : 'negative'}">${motion.approved ? '通过' : '否决'}</em></div>`).join('')}</div>` : ''}
  </section>`;
}

function renderObjectives(state) {
  const objectives = currentObjectiveList(state);
  return `<section class="panel panel--objectives">
    <div class="panel-head">
      <div><span class="eyebrow">FAMILY AGENDA</span><h2>本阶段目标</h2></div>
      <span class="panel-head__meta">${objectives.filter((item) => item.status === 'completed').length} / ${objectives.length}</span>
    </div>
    <div class="objective-list">
      ${objectives.map((objective) => `<div class="objective ${objective.status === 'completed' ? 'is-complete' : ''}">
        <span class="objective__mark">${objective.status === 'completed' ? icon('check', { size: 13 }) : icon('target', { size: 13 })}</span>
        <div class="objective__copy">
          <div class="objective__title"><strong>${escapeHtml(objective.title)}</strong><span>${objective.status === 'completed' ? '已完成' : formatProgress(objective)}</span></div>
          <p>${escapeHtml(objective.description)}</p>
          ${progress(objective.percent, { tone: objective.status === 'completed' ? 'green' : 'gold' })}
        </div>
      </div>`).join('')}
    </div>
  </section>`;
}

function formatProgress(objective) {
  if (objective.metric === 'netWorth') return `${formatMoney(objective.progress)} / ${formatMoney(objective.target)}`;
  return `${formatNumber(objective.progress, 0)} / ${formatNumber(objective.target, 0)}`;
}

function renderProjects(state) {
  const projects = projectsView(state);
  if (!projects.length) return '';
  return `<section class="panel project-strip">
    <div class="panel-head">
      <div><span class="eyebrow">UNDER CONSTRUCTION</span><h2>正在建设中的未来</h2></div>
      <button class="text-button" data-action="navigate" data-view="group">项目全景 ${icon('arrowRight', { size: 13 })}</button>
    </div>
    <div class="project-cards">
      ${projects.map((project) => `<div class="project-card">
        <span class="project-card__icon">${icon(project.type === 'new-company' ? 'building' : project.type === 'market-expansion' ? 'ship' : 'gear', { size: 17 })}</span>
        <div><strong>${escapeHtml(projectLabel(project))}</strong><small>${project.monthsRemaining} 个月后完成 · 投入 ${formatMoney(project.investment ?? 0)}</small></div>
        <span class="project-card__progress">${progress(projectProgress(project), { tone: 'gold' })}</span>
      </div>`).join('')}
    </div>
  </section>`;
}

function projectProgress(project) {
  const total = Math.max(1, project.completeTick - project.startedTick);
  const elapsed = Math.max(0, 1 - project.monthsRemaining * 30 / total);
  return Math.max(0.04, Math.min(1, elapsed));
}

function projectLabel(project) {
  if (project.type === 'new-company') return `${project.country?.name ?? ''}${project.industry?.shortName ?? ''}新公司`;
  if (project.type === 'market-expansion') return `${project.company?.name ?? '企业'} · 进入${project.country?.name ?? ''}`;
  return `${project.company?.name ?? '企业'} · 产能扩建`;
}

function renderOpportunities(state) {
  const opportunities = opportunityList(state, 3);
  return `<section class="panel panel--opportunities">
    <div class="panel-head">
      <div><span class="eyebrow">DEAL DESK</span><h2>今日机会</h2></div>
      <button class="text-button" data-action="navigate" data-view="markets">研究市场 ${icon('arrowRight', { size: 13 })}</button>
    </div>
    <div class="opportunity-cards">
      ${opportunities.map((opportunity) => `<button class="opportunity-card" data-action="quick-build" data-country-id="${opportunity.country.id}" data-industry-id="${opportunity.industry.id}" data-region-id="${opportunity.region?.id ?? ''}">
        <span class="opportunity-card__head">
          <span class="opportunity-card__flag" style="--country-color:${opportunity.country.color}">${escapeHtml(opportunity.country.emblem)}</span>
          ${pill(`缺口 ${(opportunity.gap * 100 - 100).toFixed(0)}%`, opportunity.gap > 1.2 ? 'positive' : 'neutral')}
        </span>
        <strong>${escapeHtml(opportunity.industry.shortName)} · ${escapeHtml(opportunity.country.shortName)}</strong>
        <p>${escapeHtml(opportunity.region?.name ?? '')}的需求超过了可及产能，价格指数 ${formatNumber(opportunity.priceIndex, 1)}。</p>
        <span class="opportunity-card__footer">评估进入方案 ${icon('arrowRight', { size: 12 })}</span>
      </button>`).join('')}
    </div>
  </section>`;
}

function renderMarketPulse(state) {
  const industries = allIndustrySummaries(state)
    .slice()
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 5);
  return `<section class="market-pulse">
    <div class="market-pulse__lead"><span class="eyebrow">MARKET TAPE</span><strong>市场温度</strong></div>
    ${industries.map((item) => `<button class="market-pulse__item" data-action="open-market" data-industry-id="${item.definition.id}">
      <span class="market-pulse__industry" style="--industry-color:${item.definition.color}">${icon(item.definition.icon, { size: 14 })}${escapeHtml(item.definition.shortName)}</span>
      <span class="market-pulse__price">${formatNumber(item.avgPrice, 1)}</span>
      <span class="delta ${item.avgChange >= 0 ? 'positive' : 'negative'}">${item.avgChange >= 0 ? '↑' : '↓'} ${formatPercent(Math.abs(item.avgChange), 1)}</span>
      ${miniSparkline(
        Object.values(state.world.markets)
          .filter((market) => market.industryId === item.definition.id)
          .flatMap((market) => market.history?.slice(-8).map((point) => point.priceIndex) ?? [100]),
        { width: 74, height: 24, color: item.avgChange >= 0 ? 'var(--positive)' : 'var(--negative)' },
      )}
    </button>`).join('')}
  </section>`;
}

export function renderMinimalDashboard(state, ui) {
  const player = playerSnapshot(state);
  const group = getPlayerGroup(state);
  if (!player || !group) return emptyState('世界数据缺失', '请返回菜单重新创建世界。', 'alert');
  const rank = groupRank(state, player.id);
  const log = (state.player.automation?.executionLog ?? []).slice(0, 3);
  const latest = (state.world.events ?? []).filter((event) => !event.read).slice(0, 3);
  return `<div class="view view--minimal">
    <header class="minimal-head">
      <div><span class="eyebrow">MINIMAL MODE · 你只需要拍板</span><h1>董事长，今天只做几个决定。</h1><p>${escapeHtml(group.name)} 的经理们正在执行保守策略。你不需要翻每一张报表；世界会把真正重要的选择递到你面前。</p></div>
      <div class="minimal-head__actions"><button class="button button--ghost button--small" data-action="toggle-minimal-mode">切回完整终端</button><button class="button button--primary button--small" data-action="toggle-pause">${icon('play', { size: 13 })} 继续时间</button></div>
    </header>
    <div class="minimal-kpis">
      <div><span>现金</span><strong>${formatMoney(group.cash ?? 0)}</strong><small>安全线 ${formatPercent(group.cash / Math.max(1, group.assets), 0)}</small></div>
      <div><span>集团估值</span><strong>${formatMoney(group.valuation ?? 0)}</strong><small>全球 #${rank ?? '—'}</small></div>
      <div><span>月利润</span><strong class="${(group.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(group.monthly?.profit ?? 0)}</strong><small>${formatPercent(group.monthly?.margin ?? 0, 1)} 净利率</small></div>
      <div><span>经理模式</span><strong>L3 自动</strong><small>${log.length ? `最近动作 ${log[0]?.label ?? log[0]?.action ?? '执行中'}` : '等待下一个月度结算'}</small></div>
    </div>
    <section class="panel minimal-decision-panel">
      <div class="panel-head"><div><span class="eyebrow">YOUR ONLY JOB · 待你拍板</span><h2>今天的商业决策</h2></div><span class="panel-head__meta">选项会真实改变集团</span></div>
      ${renderDecisionQueue(state, { limit: 3 })}
    </section>
    ${renderLeaderboard(state, ui)}
    ${renderWarPanel(state, { compact: true })}
    <div class="minimal-bottom-grid">
      <section class="panel"><div class="panel-head"><div><span class="eyebrow">WORLD PULSE</span><h2>世界仍在发生</h2></div><button class="text-button" data-action="navigate" data-view="events">全部情报 ${icon('arrowRight', { size: 12 })}</button></div><div class="minimal-news">${latest.length ? latest.map((event) => `<button data-action="open-event" data-event-id="${event.id}"><span>${escapeHtml(event.headline)}</span><small>${event.year}.${String(event.month).padStart(2, '0')} · ${escapeHtml(eventMeta(event.type).label)}</small></button>`).join('') : '<p class="muted">世界很安静，安静得让人不安。</p>'}</div></section>
      <section class="panel"><div class="panel-head"><div><span class="eyebrow">AUTOMATION LOG</span><h2>经理在做什么</h2></div><span class="panel-head__meta">${state.player.automation?.group?.level === 3 ? 'L3 全自动' : `L${state.player.automation?.group?.level ?? 0}`}</span></div><div class="minimal-log">${log.length ? log.map((entry) => `<div><strong>${escapeHtml(entry.label ?? entry.action ?? '执行经营动作')}</strong><small>${entry.tick ? `第 ${entry.tick} 日` : '最近一次结算'} · ${escapeHtml(entry.status ?? '已执行')}</small></div>`).join('') : '<p class="muted">经理还没有执行动作。第一个月结算后会留下记录。</p>'}</div></section>
    </div>
    <div class="minimal-footer"><span>${icon('sparkle', { size: 13 })} 极简模式不删减经济系统，只是把操作交给保守的自动化经理。</span><button class="text-button" data-action="open-help">看董事长手册</button></div>
  </div>`;
}

export function renderDashboard(state, ui) {
  const player = playerSnapshot(state);
  const global = globalSnapshot(state);
  if (!player) return emptyState('世界数据缺失', '请返回菜单重新创建世界。', 'alert');
  const date = formatGameDate(state.clock);
  const selectedCountry = countrySummary(state, ui.selectedCountryId ?? state.config.basic.hqCountryId);
  const unread = state.world.events.filter((event) => !event.read).length;
  return `<div class="view view--dashboard">
    <header class="page-head page-head--dashboard">
      <div>
        <span class="eyebrow">${escapeHtml(date)} · ${escapeHtml(cycleLabel(global.cycle))}周期 · ${unread} 条未读情报</span>
        <h1>${greeting()}</h1>
        <p>世界仍在运转。${selectedCountry ? `${escapeHtml(selectedCountry.definition.name)}的市场信心为 ${formatNumber(selectedCountry.macro.consumerConfidence, 0)}。` : ''}你的下一步，会改变这张地图上的某些数字。</p>
      </div>
      <div class="page-head__meta">
        <span class="date-display"><small>SIMULATION DATE</small><strong data-live-date>${escapeHtml(date)}</strong></span>
        <button class="button button--outline button--small" data-action="navigate" data-view="archive">${icon('save', { size: 15 })} 保存进度</button>
      </div>
    </header>
    ${renderHero(state, player, global)}
    ${renderMetricStrip(player)}
    ${renderLeaderboard(state, ui)}
    ${renderWarPanel(state)}
    <section class="panel decision-queue-panel">
      <div class="panel-head"><div><span class="eyebrow">YOUR DESK · 待你拍板</span><h2>商业决策</h2></div><button class="button button--ghost button--small" data-action="navigate" data-view="events">全部事件 ${icon('arrowRight', { size: 12 })}</button></div>
      ${renderDecisionQueue(state)}
    </section>
    <div class="dashboard-main-grid">
      ${renderMapPanel(state, player)}
      <div class="dashboard-side-stack">
        ${renderIntelligence(state)}
      </div>
    </div>
    <div class="dashboard-two-grid">
      ${renderPortfolio(state, player)}
      ${renderAssetStructure(state, player)}
    </div>
    <div class="dashboard-two-grid">
      ${renderApprovalQueue(state)}
      ${renderObjectives(state)}
    </div>
    ${renderProjects(state)}
    ${renderOpportunities(state)}
    ${renderMarketPulse(state)}
  </div>`;
}
