/**
 * 《资本时代》应用控制器。
 * - 管理新世界向导、存档与页面导航
 * - 将用户事件路由到 sim/actions.js
 * - 将时间引擎事件映射为界面更新
 * 业务规则不写在这里；所有经济计算来自 src/sim。
 */
import { COUNTRIES } from '../data/countries.js';
import { INDUSTRIES } from '../data/industries.js';
import { getRegionsOfCountry } from '../data/regions.js';
import {
  applyPresetToConfig,
  createDefaultConfig,
  setAllOptionalRules,
  setRuleEnabled,
  updateConfigField,
} from '../data/settings.js';
import { createSeed } from '../core/rng.js';
import { formatGameDate, progressOf } from '../core/date.js';
import { escapeHtml, formatMoney, formatNumber } from '../core/format.js';
import { generateWorld } from '../generation/worldgen.js';
import { createEngine } from '../sim/engine.js';
import { getPlayerGroup, groupRank } from '../sim/selectors.js';
import * as actions from '../sim/actions.js';
import {
  saveGame,
  saveAutosave,
  listSaves,
  loadGame,
  deleteSave,
  exportSaveJson,
  importSaveJson,
} from '../sim/save.js';
import { markAllEventsRead, markEventRead, pushEvent } from '../sim/events.js';
import { actionDismissDirector, actionHireDirector } from '../sim/board.js';
import { actionUpdateStrategyPlan } from '../sim/strategyPlan.js';
import { setFamilyHeir, trainFamilyMember } from '../sim/family.js';
import { pendingDecisionEvents, resolveDecisionEvent } from '../sim/decisions.js';
import { configureMinimalAutomation } from '../sim/minimal.js';
import { supportHaoliyouWar } from '../sim/haoliyou.js';
import { buyStock, configureTradingMode, sellStock } from '../sim/trading.js';
import {
  WIZARD_STEPS,
  buildWizardPreviewMarkup,
  renderWizard,
} from './wizard.js';
import { renderDashboard, renderMinimalDashboard } from './views/dashboard.js';
import { renderWorld } from './views/world.js';
import { renderMarkets } from './views/markets.js';
import { renderGroup } from './views/group.js';
import { renderCompanies } from './views/companies.js';
import { renderFinance } from './views/finance.js';
import { renderStrategy } from './views/strategy.js';
import { renderStrategy as renderPlanning } from './views/planning.js';
import { renderInvestment } from './views/investment.js';
import { renderTrading } from './views/trading.js';
import { renderRegions } from './views/regions.js';
import { renderBoard } from './views/board.js';
import { renderRelations } from './views/relations.js';
import { renderResearch } from './views/research.js';
import { renderMissions } from './views/missions.js';
import { renderEvents } from './views/events.js';
import { renderArchive } from './views/archive.js';
import { GUIDE_STEPS, guideStep, renderGuideCard } from './guide.js';
import { renderModal } from './modals.js';
import { renderWorldMap } from './map.js';
import { countryCrest, groupCrest } from './branding.js';
import { icon } from './icons.js';
import { toastMarkup } from './components.js';
import { eventMeta } from './labels.js';
import {
  approveAutomationRecommendation,
  applyCompanyTemplate,
  createAutomationSubgroup,
  addAutomationRule,
  rejectAutomationRecommendation,
  removeAutomationRule,
  saveCustomTemplate,
  setAutomationLevel,
  setGroupAutomationPolicy,
  updateAutomationRule,
  updateCompanyAutomationPreferences,
  ensureAutomationState,
} from '../sim/automation.js';

const VIEW_META = Object.freeze({
  overview: { label: '集团总览', eyebrow: 'COMMAND CENTER', icon: 'overview', render: renderDashboard },
  world: { label: '全球地图', eyebrow: 'GLOBAL MARKET ATLAS', icon: 'world', render: renderWorld },
  companies: { label: '企业管理', eyebrow: 'OPERATIONS', icon: 'companies', render: renderCompanies },
  investment: { label: '投资市场', eyebrow: 'CAPITAL MARKETS', icon: 'finance', render: renderInvestment },
  trading: { label: '炒股终端', eyebrow: 'INVESTMENT COMPANY DESK', icon: 'markets', render: renderTrading },
  finance: { label: '金融中心', eyebrow: 'TREASURY & BANKING', icon: 'bank', render: renderFinance },
  regions: { label: '区域控制', eyebrow: 'REGIONAL CONTROL', icon: 'grid', render: renderRegions },
  planning: { label: '集团战略', eyebrow: 'GROUP STRATEGY', icon: 'target', render: renderPlanning },
  strategy: { label: '自动化中心', eyebrow: 'AUTOMATION CENTER', icon: 'sliders', render: renderStrategy },
  board: { label: '董事会', eyebrow: 'BOARD OF DIRECTORS', icon: 'board', render: renderBoard },
  relations: { label: '商业关系', eyebrow: 'RELATIONSHIPS', icon: 'handshake', render: renderRelations },
  research: { label: '研发中心', eyebrow: 'R&D CENTER', icon: 'chip', render: renderResearch },
  events: { label: '新闻与事件', eyebrow: 'INTELLIGENCE', icon: 'events', render: renderEvents },
  missions: { label: '任务与成就', eyebrow: 'MISSIONS & LEGACY', icon: 'sparkle', render: renderMissions },
  settings: { label: '游戏设置', eyebrow: 'SETTINGS & ARCHIVE', icon: 'gear', render: renderArchive },
  // Backward-compatible standalone routes retained for existing links and saved tabs.
  markets: { label: '市场', eyebrow: 'MARKET INTELLIGENCE', icon: 'markets', render: renderMarkets },
  group: { label: '集团档案', eyebrow: 'FAMILY OFFICE', icon: 'group', render: renderGroup },
  archive: { label: '档案', eyebrow: 'ARCHIVE', icon: 'archive', render: renderArchive },
});

const NAV_ITEMS = Object.freeze([
  'overview', 'world', 'companies', 'investment', 'finance', 'regions', 'planning',
  'strategy', 'board', 'relations', 'research', 'events', 'missions', 'settings',
]);

function generateSeed() {
  return createSeed('CE');
}

function formatPercentForView(value) {
  return `${Math.round(value * 1000) / 10}%`;
}

function parseFieldValue(element) {
  const type = element.dataset.type ?? (element.type === 'number' || element.type === 'range' ? 'number' : 'string');
  if (element.type === 'checkbox') return element.checked;
  if (type === 'number') {
    const parsed = Number(element.value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return element.value;
}

export class CapitalEraApp {
  constructor(root) {
    this.root = root;
    this.state = null;
    this.engine = null;
    this.view = 'overview';
    this.ui = {
      selectedCountryId: 'tangyuan',
      selectedRegionId: null,
      selectedIndustryId: 'technology',
      companyTab: 'mine',
      eventFilter: 'all',
    };
    this.wizard = this.createWizard();
    this.modal = null;
    this.resumeAfterModal = false;
    this.toasts = [];
    this.toastSequence = 0;
    this.toastTimers = new Map();
    this.seenEventIds = new Set();
    this.bindEvents();
    this.renderScreen();
    this.renderOverlays();
  }

  createWizard(presetId = 'standard') {
    const seed = generateSeed();
    const config = createDefaultConfig({
      presetId,
      seed,
      gameName: '资本时代：新世界',
      groupName: '远见控股',
      hqCountryId: 'tangyuan',
      familyName: '林',
    });
    config.meta.customised = false;
    return {
      step: 0,
      config,
      error: null,
      preview: null,
      previewState: null,
      visited: new Set([0]),
    };
  }

  bindEvents() {
    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.root.addEventListener('change', (event) => this.handleChange(event));
    this.root.addEventListener('input', (event) => this.handleInput(event));
    document.addEventListener('keydown', (event) => this.handleKeydown(event));
    window.addEventListener('beforeunload', () => {
      if (this.state && !this.state.clock.ended) {
        try {
          saveAutosave(this.state);
        } catch {
          // 浏览器关闭时无法保证存储成功，静默处理。
        }
      }
    });
  }

  /* ───────────────────────────── 渲染 ───────────────────────────── */

  renderScreen() {
    let markup;
    if (!this.state) {
      markup = renderWizard(this.wizard);
      document.body.className = 'is-wizard';
    } else {
      markup = this.renderGameShell();
      document.body.className = 'is-game';
    }
    this.root.innerHTML = `<div id="app-screen">${markup}</div><div id="modal-root"></div><div id="toast-root"></div>`;
    this.updateClockUI();
  }

  renderOverlays() {
    const modalRoot = this.root.querySelector('#modal-root');
    if (modalRoot) {
      modalRoot.innerHTML = this.modal ? renderModal(this.state, this.modal) : '';
    }
    this.renderToasts();
  }

  renderGameShell() {
    const state = this.state;
    const player = getPlayerGroup(state);
    const unread = state.world.events.filter((event) => !event.read).length;
    const decisionCount = pendingDecisionEvents(state).length;
    const clock = state.clock;
    const viewMeta = VIEW_META[this.view] ?? VIEW_META.overview;
    const minimal = Boolean(state.config.basic.minimalMode);
    const content = minimal && this.view === 'overview' ? renderMinimalDashboard(state, this.ui) : viewMeta.render(state, this.ui);
    const latestNews = (state.world.news ?? []).slice(0, 3);
    const hq = state.world.countries[state.config.basic.hqCountryId];
    const groupCountry = COUNTRIES.find((country) => country.id === player?.countryId);
    const rank = player ? groupRank(state, player.id) : null;
    const isPlaying = clock.speed > 0 && !clock.ended;
    return `<div class="app-shell">
      <aside class="sidebar">
        <div class="sidebar__brand">
          <span class="brand-mark">CE</span>
          <div class="brand-wordmark"><strong>CAPITAL ERA</strong><span>资本时代</span></div>
          <span class="sidebar__edition">PHASE IV</span>
        </div>
        <button class="sidebar__group" data-action="navigate" data-view="${state.config.basic.tradingMode ? 'trading' : 'planning'}">
          <span class="sidebar__group-avatar">${groupCrest(player, { size: 'sm' })}</span>
          <span class="sidebar__group-copy">
            <strong>${escapeHtml(player?.name ?? '')}</strong>
            <small>${escapeHtml(groupCountry?.shortName ?? '')} · ${escapeHtml(player?.styleName ?? '家族经营')}</small>
          </span>
          <span class="sidebar__group-arrow">${icon('arrowRight', { size: 13 })}</span>
        </button>
        <nav class="sidebar-nav" aria-label="主导航">
          ${this.visibleNavItems().map((id) => {
            const item = VIEW_META[id];
            return `<button class="sidebar-nav__item ${this.view === id ? 'is-active' : ''}" data-action="navigate" data-view="${id}" ${this.view === id ? 'aria-current="page"' : ''}>
              <span class="sidebar-nav__icon">${icon(item.icon, { size: 18 })}</span>
              <span>${item.label}</span>
              ${id === 'overview' && decisionCount ? `<em class="nav-badge nav-badge--decision">${decisionCount}</em>` : ''}
              ${id === 'events' && unread ? `<em class="nav-badge">${unread > 9 ? '9+' : unread}</em>` : ''}
              ${this.view === id ? '<i class="nav-active-mark"></i>' : ''}
            </button>`;
          }).join('')}
        </nav>
        <div class="time-console">
          <div class="time-console__head"><span class="eyebrow">SIMULATION</span><span class="time-state ${isPlaying ? 'is-running' : ''}"><i></i>${isPlaying ? '运行中' : '已暂停'}</span></div>
          <div class="time-console__date" data-live-date>${escapeHtml(formatGameDate(clock))}</div>
          <div class="speed-controls">
            <button class="speed-button speed-button--toggle ${isPlaying ? 'is-playing' : ''}" data-action="toggle-pause" aria-label="${isPlaying ? '暂停' : '开始'}">${icon(isPlaying ? 'pause' : 'play', { size: 15 })}</button>
            ${[1, 2, 4].map((speed) => `<button class="speed-button ${clock.speed === speed ? 'is-active' : ''}" data-action="set-speed" data-speed="${speed}">${speed}×</button>`).join('')}
          </div>
          <div class="time-progress"><span data-clock-progress style="width:${(progressOf(clock) * 100).toFixed(2)}%"></span></div>
          <div class="time-console__meta"><span>${clock.startYear} — ${clock.startYear + clock.durationYears}</span><span>${formatNumber(progressOf(clock) * 100, 1)}%</span></div>
        </div>
        <div class="sidebar__footer">
          <button class="sidebar-footer-button" data-action="guide-open">${icon('sparkle', { size: 16 })}<span>向导</span></button>
          <button class="sidebar-footer-button" data-action="open-help">${icon('info', { size: 16 })}<span>董事长手册</span></button>
          <button class="sidebar-footer-button" data-action="quick-save">${icon('save', { size: 16 })}<span>保存</span></button>
        </div>
      </aside>
      <main class="app-main">
        <header class="topbar">
          <div class="topbar__identity">
            <span class="topbar__eyebrow">${escapeHtml(viewMeta.eyebrow)}</span>
            <div class="topbar__title-row"><h1>${escapeHtml(viewMeta.label)}</h1><span class="topbar__divider"></span><span class="topbar__date" data-live-date>${escapeHtml(formatGameDate(clock))}</span><span class="topbar__mobile-date" data-live-date>${escapeHtml(formatGameDate(clock))}</span></div>
          </div>
          <div class="topbar__metrics topbar__metrics--terminal">
            ${this.state ? `<div class="topbar-metric" title="母公司可动用现金；子公司另持有 ${formatMoney(player?.companyCash ?? 0)}，并表 ${formatMoney(player?.totalCash ?? player?.cash ?? 0)}"><span>集团现金</span><strong data-terminal-metric="cash">${formatMoney(player?.cash ?? 0)}</strong></div>
            <div class="topbar-metric"><span>总资产</span><strong data-terminal-metric="assets">${formatMoney(player?.assets ?? 0)}</strong></div>
            <div class="topbar-metric"><span>总负债</span><strong data-terminal-metric="debt">${formatMoney(player?.debt ?? 0)}</strong></div>
            <div class="topbar-metric"><span>集团估值</span><strong data-terminal-metric="valuation">${formatMoney(player?.valuation ?? 0)}</strong></div>
            <div class="topbar-metric"><span>当期利润</span><strong data-terminal-metric="profit" class="${(player?.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(player?.monthly?.profit ?? 0)}</strong></div>
            <div class="topbar-metric topbar-metric--rank"><span>全球排名</span><strong data-terminal-metric="rank">#${rank ?? '—'}</strong></div>` : ''}
          </div>
          <div class="topbar__actions">
            <div class="topbar-speed">
              <button class="topbar-speed__play ${isPlaying ? 'is-playing' : ''}" data-action="toggle-pause" aria-label="${isPlaying ? '暂停' : '开始'}">${icon(isPlaying ? 'pause' : 'play', { size: 13 })}</button>
              ${[1, 2, 4].map((speed) => `<button class="topbar-speed__item ${clock.speed === speed ? 'is-active' : ''}" data-action="set-speed" data-speed="${speed}">${speed}×</button>`).join('')}
            </div>
            ${decisionCount ? `<button class="topbar-decision-chip" data-action="open-next-decision"><span>${icon('bolt', { size: 12 })} 待拍板</span><strong>${decisionCount}</strong></button>` : ''}
            <button class="icon-button topbar__notification" data-action="navigate" data-view="events" aria-label="查看情报">
              ${icon('events', { size: 17 })}
              ${unread ? `<span class="notification-badge">${unread > 9 ? '9+' : unread}</span>` : ''}
            </button>
            <button class="button button--small button--outline topbar__help" data-action="open-help">${icon('info', { size: 14 })} 手册</button>
            <div class="mobile-speed">
              <button class="mobile-speed__play" data-action="toggle-pause" aria-label="暂停或继续">${icon(isPlaying ? 'pause' : 'play', { size: 15 })}</button>
              ${[1, 2, 4].map((speed) => `<button class="mobile-speed__item ${clock.speed === speed ? 'is-active' : ''}" data-action="set-speed" data-speed="${speed}">${speed}×</button>`).join('')}
            </div>
          </div>
        </header>
        ${latestNews.length ? `<div class="news-tape">
          <span class="news-tape__label">${icon('bolt', { size: 12 })} LIVE</span>
          <div class="news-tape__list">
            ${latestNews.map((event) => `<button class="news-tape__item" data-action="open-event" data-event-id="${event.id}"><span>${escapeHtml(event.headline)}</span><small>${event.year}.${String(event.month).padStart(2, '0')}</small></button>`).join('')}
          </div>
          <button class="news-tape__more" data-action="navigate" data-view="events">全部 ${icon('arrowRight', { size: 12 })}</button>
        </div>` : ''}
        <div class="view-scroll" id="view-scroll">
          ${content}
        </div>
        <footer class="app-footer">
          <span>CAPITAL ERA · 资本时代</span>
          <span>${escapeHtml(state.config.basic.seed)} · ${escapeHtml(state.config.basic.gameName)}</span>
          <span>${clock.ended ? '时代已结束' : '实时世界模拟中'}</span>
        </footer>
      </main>
      ${renderGuideCard(state)}
    </div>`;
  }

  updateClockUI() {
    if (!this.state) return;
    const clock = this.state.clock;
    const date = formatGameDate(clock);
    const isPlaying = clock.speed > 0 && !clock.ended;
    for (const element of this.root.querySelectorAll('[data-live-date]')) {
      element.textContent = date;
    }
    for (const element of this.root.querySelectorAll('[data-clock-progress]')) {
      element.style.width = `${(progressOf(clock) * 100).toFixed(2)}%`;
    }
    for (const button of this.root.querySelectorAll('.speed-button[data-speed]')) {
      button.classList.toggle('is-active', Number(button.dataset.speed) === clock.speed);
    }
    for (const button of this.root.querySelectorAll('.mobile-speed__item[data-speed], .topbar-speed__item[data-speed]')) {
      button.classList.toggle('is-active', Number(button.dataset.speed) === clock.speed);
    }
    for (const button of this.root.querySelectorAll('[data-action="toggle-pause"]')) {
      button.innerHTML = icon(isPlaying ? 'pause' : 'play', { size: 15 });
      button.classList.toggle('is-playing', isPlaying);
      button.setAttribute('aria-label', isPlaying ? '暂停时间' : '继续时间');
    }
    const stateLabel = this.root.querySelector('.time-state');
    if (stateLabel) {
      stateLabel.classList.toggle('is-running', isPlaying);
      stateLabel.innerHTML = `<i></i>${isPlaying ? '运行中' : '已暂停'}`;
    }
    document.title = `${date} · ${this.state.config.basic.groupName} | 资本时代`;
    const percent = this.root.querySelector('.time-console__meta span:last-child');
    if (percent) percent.textContent = `${formatNumber(progressOf(clock) * 100, 1)}%`;
  }

  currentViewContent() {
    if (!this.state) return '';
    const minimal = Boolean(this.state.config?.basic?.minimalMode);
    if (minimal && this.view === 'overview') return renderMinimalDashboard(this.state, this.ui);
    const viewMeta = VIEW_META[this.view] ?? VIEW_META.overview;
    return viewMeta.render(this.state, this.ui);
  }

  updateDecisionChrome(count) {
    const actions = this.root.querySelector('.topbar__actions');
    if (actions) {
      let chip = actions.querySelector('.topbar-decision-chip');
      if (!count) {
        chip?.remove();
      } else if (!chip) {
        chip = document.createElement('button');
        chip.className = 'topbar-decision-chip';
        chip.dataset.action = 'open-next-decision';
        chip.innerHTML = `<span>${icon('bolt', { size: 12 })} 待拍板</span><strong>${count}</strong>`;
        const notification = actions.querySelector('.topbar__notification');
        actions.insertBefore(chip, notification ?? null);
      } else {
        const value = chip.querySelector('strong');
        if (value) value.textContent = String(count);
      }
    }
    const overviewButton = this.root.querySelector('[data-action="navigate"][data-view="overview"]');
    if (overviewButton) {
      let badge = overviewButton.querySelector('.nav-badge--decision');
      if (!count) badge?.remove();
      else if (!badge) overviewButton.insertAdjacentHTML('beforeend', `<em class="nav-badge nav-badge--decision">${count}</em>`);
      else badge.textContent = String(count);
    }
  }

  updateTopbarMetrics() {
    if (!this.state) return;
    const player = getPlayerGroup(this.state);
    if (!player) return;
    const values = {
      cash: formatMoney(player.cash ?? 0),
      assets: formatMoney(player.assets ?? 0),
      debt: formatMoney(player.debt ?? 0),
      valuation: formatMoney(player.valuation ?? 0),
      profit: formatMoney(player.monthly?.profit ?? 0),
      rank: `#${groupRank(this.state, player.id) ?? '—'}`,
    };
    for (const [key, value] of Object.entries(values)) {
      const element = this.root.querySelector(`[data-terminal-metric="${key}"]`);
      if (element) element.textContent = value;
    }
    const profitElement = this.root.querySelector('[data-terminal-metric="profit"]');
    if (profitElement) {
      profitElement.classList.toggle('positive', (player.monthly?.profit ?? 0) >= 0);
      profitElement.classList.toggle('negative', (player.monthly?.profit ?? 0) < 0);
    }
  }

  refreshMonthUI() {
    if (!this.state) return;
    const pending = pendingDecisionEvents(this.state).length;
    const newDecision = pending > (this.lastDecisionCount ?? 0);
    if (newDecision) {
      this.addToast({ headline: '新的商业决策牌已放到你的桌上。', severity: 'warning', source: '决策桌' });
    }
    this.lastDecisionCount = pending;
    if (newDecision) this.updateDecisionChrome(pending);
    const scroll = this.root.querySelector('#view-scroll');
    const scrollTop = scroll?.scrollTop ?? 0;
    if (scroll) {
      scroll.innerHTML = this.currentViewContent();
      scroll.scrollTop = scrollTop;
      this.updateClockUI();
      this.updateTopbarMetrics();
      return;
    }
    this.renderScreen();
  }

  visibleNavItems() {
    if (this.state?.config?.basic?.tradingMode) {
      return ['trading', 'overview', 'finance', 'events', 'missions', 'settings'];
    }
    if (this.state?.config?.basic?.minimalMode) {
      return ['overview', 'events', 'missions', 'settings'];
    }
    return NAV_ITEMS;
  }

  renderView() {
    if (!this.state) return;
    const viewMeta = VIEW_META[this.view] ?? VIEW_META.overview;
    const minimal = Boolean(this.state.config.basic.minimalMode);
    const scroll = this.root.querySelector('#view-scroll');
    if (scroll) {
      scroll.innerHTML = minimal && this.view === 'overview' ? renderMinimalDashboard(this.state, this.ui) : viewMeta.render(this.state, this.ui);
      scroll.scrollTop = 0;
    } else {
      this.renderScreen();
    }
    this.updateClockUI();
    this.renderOverlays();
  }

  rerenderAll() {
    this.renderScreen();
    this.renderOverlays();
  }

  /* ───────────────────────────── 事件入口 ───────────────────────────── */

  handleClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'close-modal' && target.hasAttribute('data-modal-backdrop')) {
      if (event.target.closest('.modal')) return;
    }
    if (target.matches('input[type="checkbox"]')) return;
    event.preventDefault();
    switch (action) {
      // 通用导航
      case 'navigate':
        this.navigate(target.dataset.view, target.dataset);
        break;
      case 'set-map-layer':
        this.ui.mapLayer = target.dataset.layer ?? 'gdp';
        this.renderView();
        break;
      case 'investment-tab':
        this.ui.investmentTab = target.dataset.tab ?? 'stocks';
        this.renderView();
        break;
      case 'region-filter':
        this.ui.regionFilters = { ...(this.ui.regionFilters ?? {}), country: target.dataset.country ?? 'all' };
        this.renderView();
        break;
      case 'open-strategy-plan':
        this.openModal('strategy-plan');
        break;
      case 'submit-strategy-plan':
        this.submitStrategyPlan();
        break;
      case 'open-director':
        this.openModal('director', { roleId: target.dataset.roleId });
        break;
      case 'select-director-candidate':
        if (this.modal) {
          this.syncModalForm();
          this.modal.form = { ...(this.modal.form ?? {}), candidateId: target.dataset.candidateId };
          this.renderOverlays();
        }
        break;
      case 'submit-director':
        this.submitDirector();
        break;
      case 'submit-bulk-template':
        this.submitBulkTemplate();
        break;
      case 'dismiss-director':
        this.runActionResult(actionDismissDirector(this.state, { directorId: target.dataset.directorId }));
        break;
      case 'bulk-auto-template':
        this.openModal('bulk-template');
        break;
      case 'select-country':
        this.selectCountry(target.dataset.countryId);
        break;
      case 'open-country':
        this.ui.selectedCountryId = target.dataset.countryId;
        this.navigate('world');
        break;
      case 'select-region':
        this.selectRegion(target.dataset.regionId);
        break;
      case 'open-region':
        this.openModal('region', { regionId: target.dataset.regionId });
        break;
      case 'select-industry':
        this.ui.selectedIndustryId = target.dataset.industryId;
        this.renderView();
        break;
      case 'open-market':
        this.ui.selectedIndustryId = target.dataset.industryId;
        this.navigate('markets');
        break;
      case 'company-tab':
        this.ui.companyTab = target.dataset.tab;
        this.renderView();
        break;
      case 'filter-events':
        this.ui.eventFilter = target.dataset.filter;
        this.renderView();
        break;
      case 'mark-all-events-read':
        markAllEventsRead(this.state);
        this.renderScreen();
        this.renderOverlays();
        break;
      case 'open-event':
        this.openEvent(target.dataset.eventId);
        break;
      case 'open-decision':
        this.openModal('decision', { decisionId: target.dataset.decisionId });
        break;
      case 'open-next-decision': {
        const pending = pendingDecisionEvents(this.state);
        if (pending[0]) this.openModal('decision', { decisionId: pending[0].id });
        break;
      }
      case 'open-war':
        this.openModal('war');
        break;
      case 'trading-tab':
        this.ui.tradingTab = target.dataset.tab ?? 'stocks';
        this.renderView();
        break;
      case 'open-stock-trade':
        this.openModal('stock-trade', {
          companyId: target.dataset.companyId,
          form: { side: target.dataset.side ?? 'buy', units: 1 },
        });
        break;
      case 'submit-stock-trade':
        this.submitStockTrade();
        break;
      case 'support-war': {
        const result = supportHaoliyouWar(this.state, target.dataset.side, Number(target.dataset.amount));
        this.addToast({ headline: result.message, severity: result.ok ? 'positive' : 'negative', source: '好丽友岛战情室' });
        if (result.ok) {
          this.modal = { type: 'war' };
          this.renderScreen();
          this.renderOverlays();
        }
        break;
      }
      case 'resolve-decision': {
        const result = resolveDecisionEvent(this.state, target.dataset.decisionId, target.dataset.choiceId);
        this.addToast({ headline: result.message, severity: result.ok ? 'positive' : 'negative', source: '决策桌' });
        if (result.ok) {
          this.modal = null;
          this.renderScreen();
          this.renderOverlays();
        }
        break;
      }
      case 'open-group':
        if (target.dataset.groupId === this.state.player.groupId) this.navigate('group');
        else this.openModal('group', { groupId: target.dataset.groupId });
        break;
      case 'open-company':
        this.openModal('company-detail', { companyId: target.dataset.companyId });
        break;
      case 'open-build-company':
        this.openBuildModal({
          countryId: target.dataset.countryId,
          regionId: target.dataset.regionId,
          industryId: target.dataset.industryId,
        });
        break;
      case 'quick-build':
        this.openBuildModal({
          countryId: target.dataset.countryId,
          regionId: target.dataset.regionId,
          industryId: target.dataset.industryId,
        });
        break;
      case 'open-rnd':
        this.openModal('rnd', { companyId: target.dataset.companyId });
        break;
      case 'open-expand-market':
        this.openModal('expand-market', { companyId: target.dataset.companyId });
        break;
      case 'open-merge':
        this.openModal('merge', { companyId: target.dataset.companyId });
        break;
      case 'open-acquire':
      case 'acquire-company':
        this.openModal('acquire', { companyId: target.dataset.companyId });
        break;
      case 'open-acquisition':
        this.ui.companyTab = 'acquisitions';
        this.navigate('companies');
        break;
      case 'open-region-invest':
        this.openModal('region-invest', { regionId: target.dataset.regionId, form: { regionId: target.dataset.regionId } });
        break;
      case 'open-strategy':
        this.openModal('strategy', { form: { posture: this.state.player.strategy.posture, ...this.state.player.strategy } });
        break;
      case 'open-auto-level': {
        const scope = target.dataset.scope ?? 'group';
        const scopeId = target.dataset.scopeId ?? null;
        this.openModal('auto-level', {
          scope,
          scopeId,
          form: { level: target.dataset.level ?? undefined },
        });
        break;
      }
      case 'open-auto-policy':
        this.openModal('auto-policy');
        break;
      case 'open-auto-rule':
        this.openModal('auto-rule', {
          scope: target.dataset.scope ?? 'group',
          scopeId: target.dataset.scopeId ?? null,
        });
        break;
      case 'open-company-auto':
        this.openModal('company-auto', { companyId: target.dataset.companyId });
        break;
      case 'open-auto-subgroup':
        this.openModal('auto-subgroup');
        break;
      case 'set-board-mode':
        this.runActionResult(actions.actionSetBoardMode(this.state, { mode: target.dataset.mode }));
        break;
      case 'upgrade-management':
        this.runActionResult(actions.actionUpgradeManagementSystem(this.state));
        break;
      case 'hire-executive':
        this.runActionResult(actions.actionHireExecutive(this.state));
        break;
      case 'open-hq':
        this.openModal('hq');
        break;
      case 'open-sell-company':
        this.openModal('sell-company', { companyId: target.dataset.companyId });
        break;
      case 'open-spinoff':
        this.openModal('spinoff', { companyId: target.dataset.companyId, form: { share: '0.25' } });
        break;
      case 'open-buy-stake':
        this.openModal('buy-stake', { companyId: target.dataset.companyId, form: { sharesPercent: 10 } });
        break;
      case 'open-sell-stake':
        this.openModal('sell-stake', { companyId: target.dataset.companyId, form: { sellPercent: 100 } });
        break;
      case 'open-control':
        this.openModal('control', { companyId: target.dataset.companyId });
        break;
      case 'open-price':
        this.openModal('price', { companyId: target.dataset.companyId });
        break;
      case 'open-manager':
        this.openModal('manager', { companyId: target.dataset.companyId });
        break;
      case 'open-labor':
        this.openModal('labor', { companyId: target.dataset.companyId });
        break;
      case 'open-supply':
        this.openModal('supply', { companyId: target.dataset.companyId });
        break;
      case 'open-license':
        this.openModal('license', { companyId: target.dataset.companyId });
        break;
      case 'hire-manager':
        this.runActionResult(actions.actionHireManager(this.state, {
          companyId: target.dataset.companyId,
          managerId: target.dataset.managerId,
        }), { keepModal: true });
        break;
      case 'fire-manager':
        this.runActionResult(actions.actionFireManager(this.state, {
          companyId: target.dataset.companyId,
        }), { keepModal: true });
        break;
      case 'labor-quick': {
        const companyId = target.dataset.companyId;
        const value = Number(target.dataset.value);
        const kind = target.dataset.kind;
        const result =
          kind === 'hire'
            ? actions.actionHireStaff(this.state, { companyId, count: value })
            : kind === 'train'
              ? actions.actionTrainStaff(this.state, { companyId, amount: value })
              : actions.actionLayoffStaff(this.state, { companyId, count: value });
        this.runActionResult(result, { keepModal: true });
        break;
      }
      case 'toggle-auto-rule': {
        const automation = ensureAutomationState(this.state);
        const rule = automation ? this.findAutomationRule(automation, target.dataset.ruleId) : null;
        if (rule) {
          updateAutomationRule(this.state, { ruleId: rule.id, patch: { enabled: !rule.enabled } });
          this.renderView();
          this.addToast({ headline: `规则已${rule.enabled ? '暂停' : '启用'}。`, severity: 'info', source: '自动化中心' });
        }
        break;
      }
      case 'delete-auto-rule':
        removeAutomationRule(this.state, target.dataset.ruleId);
        this.renderView();
        this.addToast({ headline: '规则已删除。', severity: 'info', source: '自动化中心' });
        break;
      case 'approve-auto-rec': {
        const result = approveAutomationRecommendation(this.state, target.dataset.recId);
        this.runActionResult(result, { keepModal: true });
        break;
      }
      case 'reject-auto-rec': {
        const result = rejectAutomationRecommendation(this.state, target.dataset.recId);
        this.runActionResult(result, { keepModal: true });
        break;
      }
      case 'strategy-posture':
        if (this.modal?.type === 'strategy') {
          this.syncModalForm();
          this.modal.form.posture = target.dataset.posture;
          this.renderOverlays();
        }
        break;
      case 'set-posture':
        this.runActionResult(actions.actionSetStrategy(this.state, { posture: target.dataset.posture }), { keepModal: false });
        break;
      case 'save-strategy':
        this.saveInlineStrategy();
        break;
      case 'open-loan':
        this.openModal('loan');
        break;
      case 'open-repay':
        this.openModal('repay');
        break;
      case 'open-futures':
        this.openModal('futures', {
          contractId: target.dataset.contractId,
          direction: target.dataset.direction,
          form: { direction: target.dataset.direction ?? 'long', notional: 10 },
        });
        break;
      case 'close-futures':
        this.runActionResult(actions.actionCloseFutures(this.state, { positionId: target.dataset.positionId }));
        break;
      case 'submit-futures':
        this.submitFutures();
        break;
      case 'open-buy-property':
        this.openModal('property', { form: { amount: 10 } });
        break;
      case 'sell-property':
        this.runActionResult(actions.actionSellProperty(this.state, { holdingId: target.dataset.holdingId }));
        break;
      case 'open-alliance':
        this.openModal('alliance');
        break;
      case 'open-equity-swap':
        this.openModal('equity-swap');
        break;
      case 'open-bond':
        this.openModal('bond', { bondId: target.dataset.bondId, form: { faceValue: 10 } });
        break;
      case 'sell-bond':
        this.runActionResult(actions.actionSellBond(this.state, { holdingId: target.dataset.holdingId }));
        break;
      case 'submit-equity-swap':
        this.submitEquitySwap();
        break;
      case 'submit-bond':
        this.submitBond();
        break;
      case 'propose-alliance':
        this.runActionResult(actions.actionProposeAlliance(this.state, { targetGroupId: target.dataset.groupId }));
        break;
      case 'open-help':
        this.openModal('help');
        break;
      case 'open-load':
        this.openModal('load');
        break;
      case 'close-modal':
        this.closeModal();
        break;
      case 'dismiss-toast':
        this.dismissToast(target.dataset.toastId);
        break;
      case 'toggle-pause':
        this.togglePause();
        break;
      case 'set-speed':
        this.setSpeed(Number(target.dataset.speed));
        break;
      case 'set-heir': {
        const result = setFamilyHeir(this.state, target.dataset.memberId);
        this.addToast({ headline: result.message, severity: result.ok ? 'positive' : 'negative', source: '家族理事会' });
        if (result.ok) this.renderView();
        break;
      }
      case 'train-heir': {
        const result = trainFamilyMember(this.state, target.dataset.memberId, target.dataset.skill ?? 'management');
        this.addToast({ headline: result.message, severity: result.ok ? 'positive' : 'negative', source: '家族培养' });
        if (result.ok) this.renderView();
        break;
      }
      case 'ranking-metric':
        this.ui.rankingMetric = target.dataset.metric ?? 'valuation';
        this.renderView();
        break;
      case 'toggle-minimal-mode':
        if (this.state) {
          this.state.config.basic.minimalMode = !this.state.config.basic.minimalMode;
          if (this.state.config.basic.minimalMode) configureMinimalAutomation(this.state);
          this.view = 'overview';
          this.renderScreen();
          this.addToast({ headline: this.state.config.basic.minimalMode ? '已切换到极简事件模式。经理接手日常经营。' : '已回到完整商业终端。', severity: 'info', source: '经营模式' });
        }
        break;
      case 'guide-open':
        if (this.state?.player) {
          this.state.player.guide = { active: true, step: 0 };
          this.navigate('overview');
          this.addToast({ headline: '哈基高回来了。我们从头讲一遍。', severity: 'info', source: '董事长向导' });
        }
        break;
      case 'guide-next': {
        const guide = this.state?.player?.guide;
        if (!guide) break;
        const next = Math.min(GUIDE_STEPS.length, (guide.step ?? 0) + 1);
        if (next >= GUIDE_STEPS.length) {
          guide.active = false;
          this.renderScreen();
          this.addToast({ headline: '向导结束。账本交给你了，董事长。', severity: 'positive', source: '哈基高' });
          break;
        }
        guide.step = next;
        this.navigate(guideStep(next).view);
        break;
      }
      case 'guide-prev': {
        const guide = this.state?.player?.guide;
        if (!guide) break;
        guide.step = Math.max(0, (guide.step ?? 0) - 1);
        this.navigate(guideStep(guide.step).view);
        break;
      }
      case 'guide-skip':
        if (this.state?.player?.guide) {
          this.state.player.guide.active = false;
          this.renderScreen();
          this.addToast({ headline: '跳过向导。需要时随时点“向导”。', severity: 'info', source: '董事长向导' });
        }
        break;
      case 'save-current':
      case 'quick-save':
        this.saveCurrent();
        break;
      case 'delete-save':
        this.deleteSave(target.dataset.saveId);
        break;
      case 'load-save':
        this.loadSave(target.dataset.saveId);
        break;
      case 'export-save':
        this.exportCurrent();
        break;
      case 'import-save':
        this.promptImport();
        break;
      case 'return-to-menu':
        this.openConfirm({
          title: '返回新世界设置中心？',
          message: '当前世界的未保存进度会丢失。建议先保存一份本地存档。',
          confirmLabel: '返回设置中心',
          confirmAction: 'confirm-return-menu',
        });
        break;
      case 'confirm-return-menu':
        this.returnToMenu();
        break;
      case 'navigate-archive':
        this.closeModal({ resume: false });
        this.navigate('archive');
        break;
      case 'new-world':
        this.openConfirm({
          title: '开始一个全新的世界？',
          message: '当前时间线仍然保存在本地存档中。新的世界需要重新生成。',
          confirmLabel: '进入设置中心',
          confirmAction: 'confirm-return-menu',
        });
        break;
      // 向导
      case 'wizard-next':
        this.wizardNext();
        break;
      case 'wizard-back':
        this.wizardBack();
        break;
      case 'wizard-step':
        this.wizardGoTo(Number(target.dataset.step));
        break;
      case 'choose-preset':
        this.choosePreset(target.dataset.presetId);
        break;
      case 'wizard-country':
        this.setWizardCountry(target.dataset.countryId);
        break;
      case 'wizard-play-style':
        this.wizard.config.basic.minimalMode = target.dataset.style === 'minimal';
        this.wizard.config.basic.tradingMode = target.dataset.style === 'trading';
        if (this.wizard.config.basic.tradingMode) {
          this.wizard.config.rules.extended.stockMarket = true;
          this.wizard.config.rules.extended.realEstate = true;
        }
        this.wizard.preview = null;
        this.wizard.previewState = null;
        this.rerenderWizard();
        break;
      case 'wizard-start-size':
        this.updateWizardValue('basic.startSize', target.dataset.size);
        break;
      case 'wizard-suggest-name':
        this.updateWizardValue('basic.groupName', target.dataset.name);
        break;
      case 'ai-count':
        this.updateWizardValue('ai.groupsPerCountry', Number(target.dataset.count), { render: true });
        break;
      case 'ai-difficulty':
        this.updateWizardValue('ai.difficulty', target.dataset.difficulty, { render: true });
        break;
      case 'enable-all-rules':
        this.wizard.config = setAllOptionalRules(this.wizard.config, true);
        this.wizard.preview = null;
        this.wizard.previewState = null;
        this.rerenderWizard();
        break;
      case 'reroll-seed':
        this.updateWizardValue('basic.seed', generateSeed(), { render: true });
        break;
      case 'tempo-preset':
        this.applyTempoPreset(Number(target.dataset.tempo));
        break;
      case 'start-world':
        this.startNewWorld();
        break;
      // 表单提交
      case 'submit-build-company':
        this.submitBuildCompany();
        break;
      case 'submit-rnd':
        this.submitRnd();
        break;
      case 'submit-expand':
        this.submitExpand();
        break;
      case 'submit-acquire':
        this.submitAcquire();
        break;
      case 'submit-region-invest':
        this.submitRegionInvest();
        break;
      case 'submit-strategy':
        this.submitStrategy();
        break;
      case 'submit-loan':
        this.submitLoan();
        break;
      case 'submit-repay':
        this.submitRepay();
        break;
      case 'submit-merge':
        this.submitMerge();
        break;
      case 'submit-property':
        this.submitProperty();
        break;
      case 'submit-auto-level':
        this.submitAutomationLevel();
        break;
      case 'submit-auto-policy':
        this.submitAutomationPolicy();
        break;
      case 'submit-auto-rule':
        this.submitAutomationRule();
        break;
      case 'submit-company-auto':
        this.submitCompanyAutomation();
        break;
      case 'submit-auto-subgroup':
        this.submitAutomationSubgroup();
        break;
      case 'submit-buy-stake':
        this.submitBuyStake();
        break;
      case 'submit-sell-stake':
        this.submitSellStake();
        break;
      case 'submit-control':
        this.submitControl();
        break;
      case 'submit-price':
        this.submitPrice();
        break;
      case 'submit-supply':
        this.submitSupplyContract();
        break;
      case 'submit-license':
        this.submitLicenseAgreement();
        break;
      case 'submit-build-hq':
        this.submitBuildHQ();
        break;
      case 'submit-sell-company':
        this.submitSellCompany();
        break;
      case 'submit-spinoff':
        this.submitSpinoff();
        break;
      case 'set-rnd-amount':
        this.setQuickAmount('#modal-rnd-amount', target.dataset.amount);
        break;
      case 'set-loan-amount':
        this.setQuickAmount('#modal-loan-amount', target.dataset.amount);
        break;
      case 'set-region-amount':
        this.setQuickAmount('#region-invest-amount', target.dataset.amount);
        break;
      default:
        break;
    }
  }

  handleChange(event) {
    const modalField = event.target.closest('[data-modal-field]');
    if (modalField) {
      this.syncModalForm();
      const type = this.modal?.type;
      const field = modalField.dataset.modalField;
      const needsRerender =
        modalField.dataset.modalRerender === 'true' ||
        (['countryId', 'regionId', 'industryId', 'scale', 'kind'].includes(field) &&
          ['build-company', 'region-invest', 'property'].includes(type));
      if (needsRerender) this.renderOverlays();
      return;
    }
    const investmentFilter = event.target.closest('[data-investment-filter]');
    if (investmentFilter && this.state) {
      this.ui.investmentFilters = {
        ...(this.ui.investmentFilters ?? {}),
        [investmentFilter.dataset.investmentFilter]: investmentFilter.value,
      };
      this.renderView();
      return;
    }
    const tradingFilter = event.target.closest('[data-trading-country], [data-trading-industry], [data-trading-sort]');
    if (tradingFilter && this.state) {
      if (tradingFilter.dataset.tradingCountry !== undefined) this.ui.tradingCountry = tradingFilter.value;
      else if (tradingFilter.dataset.tradingIndustry !== undefined) this.ui.tradingIndustry = tradingFilter.value;
      else if (tradingFilter.dataset.tradingSort !== undefined) this.ui.tradingSort = tradingFilter.value;
      this.renderView();
      return;
    }
    const regionSort = event.target.closest('[data-region-sort]');
    if (regionSort && this.state) {
      this.ui.regionFilters = { ...(this.ui.regionFilters ?? {}), sort: regionSort.value };
      this.renderView();
      return;
    }
    const companyFilter = event.target.closest('[data-company-filter]');
    if (companyFilter && this.state) {
      this.ui.companyFilters = { ...(this.ui.companyFilters ?? {}), [companyFilter.dataset.companyFilter]: companyFilter.value };
      this.renderView();
      return;
    }
    const checkbox = event.target.closest('[data-action="toggle-rule"]');
    if (checkbox && !this.state) {
      this.wizard.config = setRuleEnabled(this.wizard.config, checkbox.dataset.ruleId, checkbox.checked);
      this.wizard.preview = null;
      this.wizard.previewState = null;
      this.rerenderWizard();
      return;
    }
    const wizardField = event.target.closest('[data-field]');
    if (wizardField && !this.state) {
      this.updateWizardValue(wizardField.dataset.field, parseFieldValue(wizardField), { render: false });
      if (['select-one'].includes(event.target.type) || ['select'].includes(wizardField.tagName.toLowerCase())) {
        this.rerenderWizard();
      }
      return;
    }
    const fileInput = event.target;
    if (fileInput.id === 'save-file-input' && fileInput.files?.[0]) {
      this.handleImportFile(fileInput.files[0]);
    }
  }

  handleInput(event) {
    const range = event.target.closest('.range-input');
    if (range) {
      const output = range.dataset.output ? document.getElementById(range.dataset.output) : null;
      if (output) {
        const numeric = Number(range.value);
        output.textContent = range.closest('.slider-row') ? `×${numeric.toFixed(1)}` : String(numeric);
      }
      if (range.id === 'strategy-dividend') {
        const label = range.closest('.modal-slider')?.querySelector('b');
        if (label) label.textContent = `${range.value}%`;
      } else if (range.id === 'strategy-risk') {
        const label = range.closest('.modal-slider')?.querySelector('b');
        if (label) label.textContent = range.value;
      }
      if (range.dataset.strategyRange) {
        const b = range.closest('.strategy-range')?.querySelector('b');
        if (b) b.textContent = range.dataset.strategyRange === 'dividendRate' ? `${range.value}%` : range.value;
      }
      if (range.dataset.field && !this.state) {
        this.updateWizardValue(range.dataset.field, Number(range.value), { render: false });
      }
      return;
    }
    const companyQuery = event.target.closest('[data-company-query]');
    if (companyQuery && this.state) {
      const value = companyQuery.value;
      this.ui.companyFilters = { ...(this.ui.companyFilters ?? {}), query: value };
      clearTimeout(this.companySearchTimer);
      this.companySearchTimer = setTimeout(() => {
        const scroll = this.root.querySelector('#view-scroll');
        const top = scroll?.scrollTop ?? 0;
        this.renderView();
        if (scroll) scroll.scrollTop = top;
        const next = this.root.querySelector('[data-company-query]');
        if (next) {
          next.focus();
          next.setSelectionRange(value.length, value.length);
        }
      }, 220);
      return;
    }
    const investmentQuery = event.target.closest('[data-investment-query]');
    if (investmentQuery && this.state) {
      const value = investmentQuery.value;
      this.ui.investmentFilters = {
        ...(this.ui.investmentFilters ?? {}),
        query: value,
      };
      clearTimeout(this.investmentSearchTimer);
      this.investmentSearchTimer = setTimeout(() => {
        const scrollTop = this.root.querySelector('#view-scroll')?.scrollTop ?? 0;
        this.renderView();
        const scroll = this.root.querySelector('#view-scroll');
        if (scroll) scroll.scrollTop = scrollTop;
        const next = this.root.querySelector('[data-investment-query]');
        if (next) {
          next.focus();
          next.setSelectionRange(value.length, value.length);
        }
      }, 220);
      return;
    }
    const tradingQuery = event.target.closest('[data-trading-query]');
    if (tradingQuery && this.state) {
      const value = tradingQuery.value;
      this.ui.tradingQuery = value;
      clearTimeout(this.tradingSearchTimer);
      this.tradingSearchTimer = setTimeout(() => {
        const scrollTop = this.root.querySelector('#view-scroll')?.scrollTop ?? 0;
        this.renderView();
        const scroll = this.root.querySelector('#view-scroll');
        if (scroll) scroll.scrollTop = scrollTop;
        const next = this.root.querySelector('[data-trading-query]');
        if (next) {
          next.focus();
          next.setSelectionRange(value.length, value.length);
        }
      }, 220);
      return;
    }
    const modalField = event.target.closest('[data-modal-field]');
    if (modalField) {
      if (!this.modal) return;
      this.modal.form = this.modal.form ?? {};
      this.modal.form[modalField.dataset.modalField] = modalField.value;
      return;
    }
    const wizardField = event.target.closest('[data-field]');
    if (wizardField && !this.state) {
      this.updateWizardValue(wizardField.dataset.field, parseFieldValue(wizardField), { render: false });
    }
  }

  handleKeydown(event) {
    if (event.key === 'Escape') {
      if (this.modal) {
        event.preventDefault();
        this.closeModal();
      }
      return;
    }
    if (!this.state || event.target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      this.togglePause();
    } else if (event.key === '1') this.setSpeed(1);
    else if (event.key === '2') this.setSpeed(2);
    else if (event.key === '4') this.setSpeed(4);
  }

  /* ───────────────────────────── 向导逻辑 ───────────────────────────── */

  rerenderWizard() {
    this.renderScreen();
    this.renderOverlays();
  }

  updateWizardValue(path, value, options = {}) {
    if (this.state) return;
    this.wizard.config = updateConfigField(this.wizard.config, path, value);
    this.wizard.preview = null;
    this.wizard.previewState = null;
    this.wizard.error = null;
    if (options.render !== false) this.rerenderWizard();
  }

  setWizardCountry(countryId) {
    this.wizard.config = updateConfigField(this.wizard.config, 'basic.hqCountryId', countryId);
    this.wizard.preview = null;
    this.wizard.previewState = null;
    this.rerenderWizard();
  }

  choosePreset(presetId) {
    this.wizard.config = applyPresetToConfig(this.wizard.config, presetId);
    this.wizard.config.basic.gameName = this.wizard.config.basic.gameName || '资本时代：新世界';
    this.wizard.preview = null;
    this.wizard.previewState = null;
    this.wizard.error = null;
    this.rerenderWizard();
  }

  applyTempoPreset(value) {
    for (const item of Object.keys(this.wizard.config.eventRates)) {
      this.wizard.config = updateConfigField(this.wizard.config, `eventRates.${item}`, value);
    }
    this.wizard.preview = null;
    this.rerenderWizard();
  }

  wizardGoTo(step) {
    if (step < 0 || step >= WIZARD_STEPS.length) return;
    if (step > this.wizard.step + 1) return;
    if (step > this.wizard.step) {
      if (!this.validateWizardStep(this.wizard.step)) return;
    }
    this.wizard.step = step;
    this.wizard.error = null;
    this.wizard.visited.add(step);
    if (step === WIZARD_STEPS.length - 1) this.ensureWizardPreview();
    this.rerenderWizard();
  }

  wizardNext() {
    if (!this.validateWizardStep(this.wizard.step)) return;
    if (this.wizard.step >= WIZARD_STEPS.length - 1) return;
    this.wizard.step += 1;
    this.wizard.visited.add(this.wizard.step);
    if (this.wizard.step === WIZARD_STEPS.length - 1) this.ensureWizardPreview();
    this.rerenderWizard();
  }

  wizardBack() {
    if (this.wizard.step <= 0) return;
    this.wizard.step -= 1;
    this.wizard.error = null;
    this.rerenderWizard();
  }

  validateWizardStep(step) {
    const config = this.wizard.config;
    let error = null;
    if (step === 1) {
      if (!COUNTRIES.some((country) => country.id === config.basic.hqCountryId)) error = '请选择有效的总部国家。';
    } else if (step === 2) {
      if (!config.basic.gameName?.trim() || config.basic.gameName.trim().length < 2) error = '请给这个时代一个至少 2 个字符的名称。';
      else if (!config.basic.groupName?.trim() || config.basic.groupName.trim().length < 2) error = '集团名称至少需要 2 个字符。';
      else if (!config.basic.familyName?.trim()) error = '请填写家族姓氏。';
    } else if (step === 4) {
      if (!config.basic.seed?.trim() || config.basic.seed.trim().length < 3) error = '随机种子至少需要 3 个字符。';
    } else if (step === 5) {
      if (![3, 4, 5].includes(Number(config.ai.groupsPerCountry))) error = 'AI 集团数量必须在 3 到 5 之间。';
    } else if (step === 9) {
      for (const [key, value] of Object.entries(config.eventRates)) {
        if (!Number.isFinite(value) || value < 0.4 || value > 2) error = `事件频率「${key}」超出范围。`;
      }
    }
    if (error) {
      this.wizard.error = error;
      this.rerenderWizard();
      return false;
    }
    return true;
  }

  ensureWizardPreview() {
    if (this.wizard.previewState) return;
    try {
      const previewConfig = structuredClone(this.wizard.config);
      previewConfig.meta.createdAt = new Date().toISOString();
      const previewState = generateWorld(previewConfig);
      this.wizard.previewState = previewState;
      const map = renderWorldMap(previewState, {
        interactive: false,
        showLabels: true,
        className: 'ce-map--preview',
        selectedCountryId: previewState.config.basic.hqCountryId,
      });
      this.wizard.preview = `${map}${buildWizardPreviewMarkup(previewState)}`;
    } catch (error) {
      console.error(error);
      this.wizard.preview = '';
      this.wizard.error = `预览世界生成失败：${error?.message ?? error}`;
    }
  }

  /**
   * 开发预览入口：?demo=1 可直接进入一个可交互的初始世界。
   * 它不写入存档，也不会改变正常的开局流程。
   */
  startDemoWorld(options = {}) {
    const seed = options.seed ?? 'CAPITAL-ERA-DEMO';
    const config = createDefaultConfig({
      presetId: options.preset ?? 'standard',
      seed,
      groupName: '远见控股',
      hqCountryId: options.country ?? 'tangyuan',
      familyName: '林',
      startSize: options.startSize ?? 'medium',
      gameName: '资本时代：新世界',
    });
    const state = generateWorld(config);
    if (this.engine) this.engine.destroy();
    this.state = state;
    this.engine = createEngine(state, { onMonth: (stateArg) => this.onEngineMonth(stateArg) });
    this.bindEngine();
    this.view = options.view ?? 'overview';
    this.ui = {
      selectedCountryId: state.config.basic.hqCountryId,
      selectedRegionId: null,
      selectedIndustryId: options.industry ?? 'technology',
      companyTab: options.companyTab ?? 'mine',
      eventFilter: 'all',
    };
    this.wizard = null;
    this.toasts = [];
    this.lastDecisionCount = pendingDecisionEvents(state).length;
    this.renderScreen();
    this.renderOverlays();
    if (options.speed && !state.clock.ended) this.engine.setSpeed(Number(options.speed));
    this.addToast({ headline: '开发预览世界已载入。', severity: 'info', source: '演示模式' });
  }

  startNewWorld() {
    if (!this.wizard.config.basic.groupName?.trim()) {
      this.wizard.step = 2;
      this.wizard.error = '请先填写集团名称。';
      this.rerenderWizard();
      return;
    }
    this.wizard.config.meta.createdAt = new Date().toISOString();
    try {
      const state = generateWorld(this.wizard.config);
      if (state.config.basic.minimalMode) configureMinimalAutomation(state);
      if (state.config.basic.tradingMode) {
        configureTradingMode(state);
        configureMinimalAutomation(state);
        state.player.automation.group.policy.allowNewCompanies = false;
        state.player.automation.group.policy.allowAcquisitions = false;
      }
      this.state = state;
      this.engine = createEngine(state, {
        onMonth: (stateArg) => this.onEngineMonth(stateArg),
      });
      this.bindEngine();
      this.view = state.config.basic.tradingMode ? 'trading' : 'overview';
      this.ui = {
        selectedCountryId: state.config.basic.hqCountryId,
        selectedRegionId: null,
        selectedIndustryId: 'technology',
        companyTab: 'mine',
        eventFilter: 'all',
      };
      this.wizard = null;
      this.toasts = [];
      this.lastDecisionCount = pendingDecisionEvents(state).length;
      this.seenEventIds = new Set(state.world.events.map((event) => event.id));
      this.renderScreen();
      this.renderOverlays();
      this.addToast({
        headline: `世界已生成：${state.config.basic.groupName}。点击左侧播放键，让时间开始。`,
        severity: 'positive',
        source: '新世界设置中心',
      });
      saveAutosave(state);
    } catch (error) {
      console.error(error);
      this.wizard.error = `世界生成失败：${error?.message ?? error}`;
      this.rerenderWizard();
    }
  }

  bindEngine() {
    if (!this.engine) return;
    this.engine.on('tick', () => this.updateClockUI());
    this.engine.on('speed', () => this.updateClockUI());
    this.engine.on('month', () => {
      this.consumePendingToasts();
      this.refreshMonthUI();
      this.renderOverlays();
      if (this.state.clock.month === 1) saveAutosave(this.state);
    });
    this.engine.on('ended', () => {
      this.renderView();
      this.openModal('confirm', {
        title: `${this.state.config.basic.gameName}的时代落幕`,
        eyebrow: 'END OF AN ERA',
        message: `你带领${this.state.config.basic.groupName}走过了 ${this.state.config.basic.durationYears} 年。最终集团净值 ${formatMoney(getPlayerGroup(this.state)?.valuation ?? 0)}。世界仍在继续，但这段家族历史已经写入档案。`,
        confirmLabel: '查看档案',
        confirmAction: 'navigate-archive',
      });
    });
    this.engine.on('error', (payload) => {
      this.addToast({ headline: `模拟结算出现错误：${payload.error?.message ?? '未知错误'}`, severity: 'negative', source: '系统' });
    });
  }

  /* ───────────────────────────── 引擎控制 ───────────────────────────── */

  togglePause() {
    if (!this.engine) return;
    this.engine.toggle();
    this.updateClockUI();
  }

  setSpeed(speed) {
    if (!this.engine) return;
    if (this.state.clock.ended) return;
    this.engine.setSpeed(speed);
    this.updateClockUI();
  }

  onEngineMonth(state) {
    this.state = state;
    if (this.state.clock.month === 1) {
      this.addToast({
        headline: `${this.state.clock.year} 年：世界进入新的年度周期。`,
        severity: 'info',
        source: '世界时钟',
      });
    }
  }

  consumePendingToasts() {
    const pending = this.state?.world?.pendingToasts ?? [];
    if (!pending.length) return;
    for (const item of pending.slice(-3)) {
      const meta = eventMeta(item.type);
      this.addToast({ headline: item.headline, severity: item.severity === 'info' ? 'info' : item.severity, source: meta.label });
    }
    this.state.world.pendingToasts = [];
  }

  /* ───────────────────────────── 导航 ───────────────────────────── */

  navigate(viewId, data = {}) {
    if (!VIEW_META[viewId]) return;
    if (!this.state) return;
    this.view = viewId;
    if (data?.tab && viewId === 'companies') this.ui.companyTab = data.tab;
    this.renderScreen();
    this.renderOverlays();
    const scroll = this.root.querySelector('#view-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  selectCountry(countryId) {
    if (!this.state) return;
    this.ui.selectedCountryId = countryId;
    if (this.view === 'world') this.renderView();
    else this.navigate('world');
  }

  selectRegion(regionId) {
    if (!this.state) return;
    const region = this.state.world.regions[regionId];
    if (!region) return;
    this.ui.selectedCountryId = region.countryId;
    this.ui.selectedRegionId = regionId;
    this.openModal('region', { regionId });
  }

  openEvent(eventId) {
    if (!this.state) return;
    const scrollTop = this.root.querySelector('#view-scroll')?.scrollTop ?? 0;
    markEventRead(this.state, eventId);
    this.renderScreen();
    const scroll = this.root.querySelector('#view-scroll');
    if (scroll) scroll.scrollTop = scrollTop;
    this.openModal('event', { eventId });
  }

  /* ───────────────────────────── 模态框 ───────────────────────────── */

  openBuildModal(prefill = {}) {
    const countryId = prefill.countryId ?? this.state.config.basic.hqCountryId;
    const regions = getRegionsOfCountry(countryId);
    const industryId = prefill.industryId ?? 'advanced';
    const fallbackRegion =
      prefill.regionId && regions.some((region) => region.id === prefill.regionId)
        ? prefill.regionId
        : regions[0]?.id;
    this.openModal('build-company', {
      form: {
        countryId,
        regionId: fallbackRegion,
        industryId,
        scale: 'standard',
        name: '',
      },
    });
  }

  openModal(type, data = {}) {
    if (this.engine?.isPlaying) {
      this.engine.pause();
      this.resumeAfterModal = true;
    }
    this.modal = { type, ...data };
    if (type === 'build-company' && !this.modal.form) this.modal.form = {};
    if (type === 'region-invest') {
      this.modal.form = this.modal.form ?? { regionId: this.modal.regionId, kind: 'infrastructure', amount: 6 };
    }
    if (type === 'property') this.modal.form = { amount: 10, ...(this.modal.form ?? {}) };
    if (type === 'load' && !this.state) {
      // 向导中的读档弹窗不需要游戏状态。
    }
    this.renderOverlays();
    this.updateClockUI();
  }

  closeModal({ resume = true } = {}) {
    this.modal = null;
    this.renderOverlays();
    if (resume && this.resumeAfterModal && this.engine && !this.state?.clock?.ended) {
      this.engine.start();
      this.resumeAfterModal = false;
      this.updateClockUI();
    } else {
      this.resumeAfterModal = false;
    }
  }

  syncModalForm() {
    if (!this.modal) return;
    const root = this.root.querySelector('#modal-root');
    if (!root) return;
    const form = { ...(this.modal.form ?? {}) };
    for (const field of root.querySelectorAll('[data-modal-field]')) {
      if (field.type === 'radio') {
        if (field.checked) form[field.dataset.modalField] = field.value;
      } else if (field.tagName === 'SELECT' && field.multiple) {
        form[field.dataset.modalField] = [...field.selectedOptions].map((option) => option.value);
      } else {
        form[field.dataset.modalField] = field.type === 'checkbox' ? field.checked : field.value;
      }
    }
    this.modal.form = form;
  }

  openConfirm({ title, message, confirmLabel, confirmAction, eyebrow = 'CONFIRM' }) {
    this.openModal('confirm', { title, message, confirmLabel, confirmAction, eyebrow });
  }

  setQuickAmount(selector, amount) {
    const input = this.root.querySelector(selector);
    if (input) {
      input.value = amount;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  /* ───────────────────────────── 玩家行动 ───────────────────────────── */

  runActionResult(result, options = {}) {
    if (!result) return;
    if (result.ok) {
      this.consumePendingToasts();
      this.addToast({ headline: result.message, severity: 'positive', source: '董事长办公室' });
      if (this.modal && !options.keepModal) this.closeModal();
      const scroll = this.root.querySelector('#view-scroll');
      const scrollTop = scroll?.scrollTop ?? 0;
      this.renderScreen();
      this.renderOverlays();
      const nextScroll = this.root.querySelector('#view-scroll');
      if (nextScroll) nextScroll.scrollTop = scrollTop;
      this.saveAutosaveIfDue();
    } else {
      this.addToast({ headline: result.message, severity: 'warning', source: '操作未完成' });
      this.renderOverlays();
    }
  }

  saveAutosaveIfDue() {
    if (!this.state || this.state.clock.tick % (12 * 30) !== 0) return;
    saveAutosave(this.state);
  }

  submitBuildCompany() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionBuildCompany(this.state, {
      countryId: form.countryId,
      regionId: form.regionId,
      industryId: form.industryId,
      segment: form.segment ?? null,
      scale: form.scale,
      name: form.name,
      partnerGroupId: form.partnerGroupId || null,
      partnerShare: Number(form.partnerShare ?? 0.49),
    });
    this.runActionResult(result);
  }

  submitRnd() {
    this.syncModalForm();
    const result = actions.actionInvestRnd(this.state, {
      companyId: this.modal?.companyId,
      amount: Number(this.modal?.form?.amount ?? 2),
    });
    this.runActionResult(result);
  }

  submitExpand() {
    this.syncModalForm();
    const result = actions.actionExpandMarket(this.state, {
      companyId: this.modal?.companyId,
      countryId: this.modal?.form?.countryId,
    });
    this.runActionResult(result);
  }

  submitAcquire() {
    this.syncModalForm();
    this.runActionResult(actions.actionAcquireCompany(this.state, { companyId: this.modal?.companyId }));
  }

  submitRegionInvest() {
    this.syncModalForm();
    const amountInput = this.root.querySelector('#region-invest-amount') ?? this.root.querySelector('[data-modal-field="amount"]');
    const amount = Number(this.modal?.form?.amount ?? amountInput?.value ?? 6);
    const result = actions.actionInvestRegion(this.state, {
      regionId: this.modal?.regionId ?? this.modal?.form?.regionId,
      kind: this.modal?.form?.kind ?? 'infrastructure',
      amount,
    });
    this.runActionResult(result);
  }

  submitStrategy() {
    this.syncModalForm();
    const root = this.root.querySelector('#modal-root');
    const dividend = Number(root?.querySelector('#strategy-dividend')?.value ?? 15);
    const risk = Number(root?.querySelector('#strategy-risk')?.value ?? 50);
    this.runActionResult(actions.actionSetStrategy(this.state, {
      posture: this.modal?.form?.posture ?? this.state.player.strategy.posture,
      dividendRate: dividend / 100,
      riskAppetite: risk / 100,
    }));
  }

  submitStrategyPlan() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actionUpdateStrategyPlan(this.state, {
      targets: {
        netWorth: Number(form.netWorth),
        revenue: Number(form.revenue),
        profit: Number(form.profit),
        debtRatio: Number(form.debtRatio) / 100,
        rndRatio: Number(form.rndRatio) / 100,
        regions: Number(form.regions),
        companies: Number(form.companies),
        acquisitions: Number(form.acquisitions),
      },
      priorities: {
        industries: form.priorityIndustries ?? [],
        countries: form.priorityCountries ?? [],
        expansion: form.expansion,
      },
      cashReservePolicy: Number(form.cashReservePolicy) / 100,
      notes: form.notes,
      horizonYears: Number(form.horizonYears),
    });
    this.runActionResult(result);
  }

  submitStockTrade() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const units = Number(form.units ?? 1);
    const companyId = this.modal?.companyId;
    const result = form.side === 'sell' ? sellStock(this.state, companyId, units) : buyStock(this.state, companyId, units);
    this.runActionResult(result);
  }

  submitDirector() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const roleId = this.modal?.roleId ?? form.roleId;
    const result = actionHireDirector(this.state, { roleId, candidateId: form.candidateId });
    this.runActionResult(result);
  }

  submitBulkTemplate() {
    this.syncModalForm();
    const templateId = this.modal?.form?.templateId;
    const group = getPlayerGroup(this.state);
    if (!group || !templateId) return;
    let applied = 0;
    let failed = 0;
    for (const companyId of group.companyIds) {
      const result = applyCompanyTemplate(this.state, companyId, templateId);
      if (result?.ok) applied += 1;
      else failed += 1;
    }
    this.runActionResult({
      ok: applied > 0,
      message: `已对 ${applied} 家企业应用模板${failed ? `，${failed} 家失败` : ''}。`,
    });
  }

  saveInlineStrategy() {
    if (!this.state) return;
    const container = this.root.querySelector('.view--group');
    if (!container) return;
    const dividend = Number(container.querySelector('[data-strategy-range="dividendRate"]')?.value ?? 15);
    const risk = Number(container.querySelector('[data-strategy-range="riskAppetite"]')?.value ?? 50);
    const posture = this.state.player.strategy.posture;
    this.runActionResult(actions.actionSetStrategy(this.state, {
      posture,
      dividendRate: dividend / 100,
      riskAppetite: risk / 100,
    }));
  }

  submitLoan() {
    this.syncModalForm();
    const amount = Number(this.root.querySelector('#modal-loan-amount')?.value ?? this.modal?.form?.amount ?? 10);
    const termMonths = Number(this.modal?.form?.termMonths ?? 36);
    this.runActionResult(actions.actionBorrow(this.state, { amount, termMonths }));
  }

  submitRepay() {
    this.syncModalForm();
    const amount = Number(this.modal?.form?.amount ?? 10);
    this.runActionResult(actions.actionRepayDebt(this.state, { amount }));
  }

  submitMerge() {
    this.syncModalForm();
    const result = actions.actionMergeCompanies(this.state, {
      survivorId: this.modal?.companyId,
      absorbedId: this.modal?.form?.absorbedId,
    });
    this.runActionResult(result);
  }

  submitFutures() {
    this.syncModalForm();
    const result = actions.actionOpenFutures(this.state, {
      contractId: this.modal?.contractId,
      direction: this.modal?.form?.direction ?? this.modal?.direction,
      notional: Number(this.modal?.form?.notional ?? 10),
    });
    this.runActionResult(result);
  }

  submitProperty() {
    this.syncModalForm();
    const result = actions.actionBuyProperty(this.state, {
      regionId: this.modal?.form?.regionId,
      amount: Number(this.modal?.form?.amount ?? 10),
    });
    this.runActionResult(result);
  }

  findAutomationRule(automation, ruleId) {
    const collections = [
      automation.group.rules ?? [],
      ...Object.values(automation.companies ?? {}).map((item) => item.rules ?? []),
      ...Object.values(automation.regional ?? {}).map((item) => item.rules ?? []),
      ...(automation.subgroups ?? []).map((item) => item.rules ?? []),
    ];
    for (const rules of collections) {
      const found = rules.find((rule) => rule.id === ruleId);
      if (found) return found;
    }
    return null;
  }

  submitAutomationLevel() {
    this.syncModalForm();
    const level = Number(this.modal?.form?.level ?? 0);
    const result = setAutomationLevel(this.state, {
      scope: this.modal?.scope ?? 'group',
      scopeId: this.modal?.scopeId ?? null,
      level,
    });
    this.runActionResult(result);
  }

  submitAutomationPolicy() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const patch = {
      minCashRatio: Number(form.minCashRatio ?? 15) / 100,
      maxDebtRatio: Number(form.maxDebtRatio ?? 60) / 100,
      rndRatio: Number(form.rndRatio ?? 8) / 100,
      riskLimit: Number(form.riskLimit ?? 60) / 100,
      largeAcquisitionThreshold: Number(form.largeAcquisitionThreshold ?? 22),
      requireApprovalAbove: Number(form.requireApprovalAbove ?? 12),
      maxMonthlyAutomationSpend: Number(form.maxMonthlyAutomationSpend ?? 35),
      allowOverseasExpansion: Boolean(form.allowOverseasExpansion),
      allowAcquisitions: Boolean(form.allowAcquisitions),
      allowNewCompanies: Boolean(form.allowNewCompanies),
      allowDividends: Boolean(form.allowDividends),
      priorityIndustries: Array.isArray(form.priorityIndustries) ? form.priorityIndustries : [],
      priorityCountries: Array.isArray(form.priorityCountries) ? form.priorityCountries : [],
    };
    const result = setGroupAutomationPolicy(this.state, patch);
    this.runActionResult(result);
  }

  submitAutomationRule() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const rule = {
      name: form.name,
      trigger: {
        metric: form.metric,
        operator: form.operator,
        threshold: Number(form.threshold ?? 0),
      },
      durationMonths: Number(form.durationMonths ?? 1),
      frequencyMonths: Number(form.frequencyMonths ?? 1),
      action: form.action,
      budget: Number(form.budget ?? 0),
      maxSpend: Number(form.maxSpend ?? 0),
      approval: form.approval,
    };
    const result = addAutomationRule(this.state, {
      scope: this.modal?.scope ?? 'group',
      scopeId: this.modal?.scopeId ?? null,
      rule,
    });
    this.runActionResult(result);
  }

  submitCompanyAutomation() {
    this.syncModalForm();
    const companyId = this.modal?.companyId;
    const form = this.modal?.form ?? {};
    const current = this.state.player.automation.companies[companyId] ?? {};
    if (form.level !== undefined) {
      const level = form.level === '' ? null : Number(form.level);
      if (level == null) {
        this.state.player.automation.companies[companyId] = {
          ...current,
          levelOverride: null,
        };
      } else {
        setAutomationLevel(this.state, { scope: 'company', scopeId: companyId, level });
      }
    }
    if (form.templateId && form.templateId !== 'custom') {
      applyCompanyTemplate(this.state, companyId, form.templateId);
    }
    const preferences = {
      pricing: form.pricing,
      procurement: form.procurement,
      hiring: form.hiring,
      training: form.training,
      rnd: form.rnd,
      production: form.production,
      maintenance: form.maintenance,
      expansion: form.expansion,
      marketingRate: Number(form.marketingRate ?? 4.5) / 100,
      trainingBudgetRate: Number(form.trainingBudgetRate ?? 0.8) / 100,
      rndBudgetRate: Number(form.rndBudgetRate ?? 5) / 100,
      targetMargin: Number(form.targetMargin ?? 12) / 100,
      inventoryMonths: Number(form.inventoryMonths ?? 1.2),
    };
    const result = updateCompanyAutomationPreferences(this.state, companyId, preferences);
    if (form.templateName?.trim()) {
      saveCustomTemplate(this.state, companyId, form.templateName.trim());
    }
    this.runActionResult(result);
  }

  submitAutomationSubgroup() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = createAutomationSubgroup(this.state, {
      name: form.name,
      companyIds: Array.isArray(form.companyIds) ? form.companyIds : [],
    });
    this.runActionResult(result);
  }

  submitBuyStake() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionBuyMinorityStake(this.state, {
      companyId: this.modal?.companyId,
      shares: Number(form.sharesPercent ?? 10) / 100,
    });
    this.runActionResult(result);
  }

  submitSellStake() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const shares = Number(form.sellPercent ?? 100) / 100;
    const result = actions.actionSellMinorityStake(this.state, {
      companyId: this.modal?.companyId,
      shares,
    });
    this.runActionResult(result);
  }

  submitControl() {
    this.syncModalForm();
    const result = actions.actionAcquireControl(this.state, {
      companyId: this.modal?.companyId,
    });
    this.runActionResult(result);
  }

  submitEquitySwap() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionSwapEquity(this.state, {
      partnerGroupId: form.partnerGroupId,
      playerCompanyId: form.playerCompanyId,
      partnerCompanyId: form.partnerCompanyId,
      percent: Number(form.percent ?? 3) / 100,
    });
    this.runActionResult(result);
  }

  submitBond() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionBuyBond(this.state, {
      bondId: form.bondId ?? this.modal?.bondId,
      faceValue: Number(form.faceValue ?? 10),
    });
    this.runActionResult(result);
  }

  submitPrice() {
    this.syncModalForm();
    const result = actions.actionSetPricePosition(this.state, {
      companyId: this.modal?.companyId,
      pricePosition: Number(this.modal?.form?.pricePosition ?? 100) / 100,
    });
    this.runActionResult(result);
  }

  submitSupplyContract() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionCreateSupplyContract(this.state, {
      buyerCompanyId: this.modal?.companyId,
      supplierCompanyId: form.supplierCompanyId,
      monthlyValue: Number(form.monthlyValue ?? 2),
      months: Number(form.months ?? 12),
      discount: Number(form.discountPercent ?? 4) / 100,
    });
    this.runActionResult(result);
  }

  submitLicenseAgreement() {
    this.syncModalForm();
    const form = this.modal?.form ?? {};
    const result = actions.actionCreateLicenseAgreement(this.state, {
      licenseeCompanyId: this.modal?.companyId,
      licensorCompanyId: form.licensorCompanyId,
      monthlyFee: Number(form.monthlyFee ?? 1),
      months: Number(form.months ?? 24),
    });
    this.runActionResult(result);
  }

  submitBuildHQ() {
    this.syncModalForm();
    const result = actions.actionBuildRegionalHQ(this.state, {
      regionId: this.modal?.form?.regionId,
    });
    this.runActionResult(result);
  }

  submitSellCompany() {
    const result = actions.actionSellCompany(this.state, { companyId: this.modal?.companyId });
    this.runActionResult(result);
  }

  submitSpinoff() {
    this.syncModalForm();
    const result = actions.actionSpinOffCompany(this.state, {
      companyId: this.modal?.companyId,
      share: Number(this.modal?.form?.share ?? 0.25),
    });
    this.runActionResult(result);
  }

  /* ───────────────────────────── 存档 ───────────────────────────── */

  saveCurrent() {
    if (!this.state) return;
    const result = saveGame(this.state, {
      label: `${this.state.config.basic.gameName} · ${this.state.clock.year}.${String(this.state.clock.month).padStart(2, '0')}`,
    });
    if (result.ok) {
      this.addToast({ headline: result.message, severity: 'positive', source: '档案室' });
      if (this.view === 'archive') this.renderView();
      if (this.modal?.type === 'load') this.renderOverlays();
    } else {
      this.addToast({ headline: result.message, severity: 'negative', source: '档案室' });
    }
  }

  loadSave(saveId) {
    const result = loadGame(saveId);
    if (!result.ok) {
      this.addToast({ headline: result.message, severity: 'negative', source: '档案室' });
      return;
    }
    if (this.engine) this.engine.destroy();
    this.engine = null;
    this.state = result.state;
    if (this.state.config?.basic?.minimalMode) configureMinimalAutomation(this.state);
    if (this.state.config?.basic?.tradingMode) {
      configureTradingMode(this.state);
      configureMinimalAutomation(this.state);
      this.state.player.automation.group.policy.allowNewCompanies = false;
      this.state.player.automation.group.policy.allowAcquisitions = false;
    }
    this.engine = createEngine(this.state, {
      onMonth: (stateArg) => this.onEngineMonth(stateArg),
    });
    this.bindEngine();
    this.modal = null;
    this.view = this.state.config?.basic?.tradingMode ? 'trading' : 'overview';
    this.ui = {
      selectedCountryId: this.state.config.basic.hqCountryId,
      selectedRegionId: null,
      selectedIndustryId: 'technology',
      companyTab: 'mine',
      eventFilter: 'all',
    };
    this.wizard = null;
    this.toasts = [];
    this.lastDecisionCount = pendingDecisionEvents(this.state).length;
    this.resumeAfterModal = false;
    this.renderScreen();
    this.renderOverlays();
    this.addToast({ headline: '存档已读取。世界停留在你离开的那个时刻。', severity: 'positive', source: '档案室' });
  }

  deleteSave(saveId) {
    const result = deleteSave(saveId);
    this.addToast({ headline: result.message, severity: result.ok ? 'info' : 'negative', source: '档案室' });
    if (this.state && this.view === 'archive') this.renderView();
    if (!this.state && this.modal?.type === 'load') this.renderOverlays();
  }

  exportCurrent() {
    if (!this.state) return;
    const json = exportSaveJson(this.state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${this.state.config.basic.gameName.replace(/[\\/:*?"<>|]/g, '_')}-${this.state.clock.year}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.addToast({ headline: '时代档案已导出为 JSON。', severity: 'positive', source: '档案室' });
  }

  promptImport() {
    const input = this.root.querySelector('#save-file-input');
    input?.click();
  }

  handleImportFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const result = importSaveJson(String(reader.result ?? ''));
      if (!result.ok) {
        this.addToast({ headline: result.message, severity: 'negative', source: '导入失败' });
        return;
      }
      if (this.engine) this.engine.destroy();
      this.engine = null;
      this.state = result.state;
      if (this.state.config?.basic?.tradingMode) {
        configureTradingMode(this.state);
        configureMinimalAutomation(this.state);
        this.state.player.automation.group.policy.allowNewCompanies = false;
        this.state.player.automation.group.policy.allowAcquisitions = false;
      }
      this.engine = createEngine(this.state, { onMonth: (stateArg) => this.onEngineMonth(stateArg) });
      this.bindEngine();
      this.modal = null;
      this.view = this.state.config?.basic?.tradingMode ? 'trading' : 'overview';
      this.ui = {
        selectedCountryId: this.state.config.basic.hqCountryId,
        selectedRegionId: null,
        selectedIndustryId: 'technology',
        companyTab: 'mine',
        eventFilter: 'all',
      };
      this.wizard = null;
      this.toasts = [];
      this.renderScreen();
      this.renderOverlays();
      this.addToast({ headline: '时代档案导入成功。', severity: 'positive', source: '档案室' });
    };
    reader.readAsText(file);
  }

  returnToMenu() {
    if (this.engine) this.engine.destroy();
    this.engine = null;
    this.state = null;
    this.modal = null;
    this.resumeAfterModal = false;
    this.toasts = [];
    this.view = 'overview';
    this.wizard = this.createWizard();
    document.title = '资本时代 · Capital Era';
    this.renderScreen();
    this.renderOverlays();
  }

  /* ───────────────────────────── Toast ───────────────────────────── */

  addToast({ headline, severity = 'info', source = '世界商业情报' }) {
    if (!headline) return;
    this.toastSequence += 1;
    const id = `toast-${this.toastSequence}`;
    this.toasts.unshift({ id, headline, severity, source });
    this.toasts = this.toasts.slice(0, 4);
    this.renderToasts();
    const timer = setTimeout(() => this.dismissToast(id), 6200);
    this.toastTimers.set(id, timer);
  }

  dismissToast(id) {
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
    const timer = this.toastTimers.get(id);
    if (timer) clearTimeout(timer);
    this.toastTimers.delete(id);
    this.renderToasts();
  }

  renderToasts() {
    const root = this.root.querySelector('#toast-root');
    if (!root) return;
    root.innerHTML = this.toasts.length
      ? `<div class="toast-stack">${this.toasts.map((toast) => toastMarkup({ ...toast, source: toast.source })).join('')}</div>`
      : '';
  }
}

export function createApp(root) {
  return new CapitalEraApp(root);
}
