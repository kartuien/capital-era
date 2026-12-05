/**
 * 集团总部：董事会、家族、财务、项目、关系与战略。
 */
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedPercent,
} from '../../core/format.js';
import { ruleEnabled } from '../../data/settings.js';
import { maxBorrowing } from '../../sim/actions.js';
import {
  boardStatus,
  currentObjectiveList,
  getPlayerGroup,
  groupRelations,
  playerSnapshot,
  projectsView,
  strategyOptions,
} from '../../sim/selectors.js';
import { familySummary } from '../../sim/family.js';
import { boardOverview } from '../../sim/board.js';
import { managementOverview } from '../../sim/management.js';
import {
  areaChart,
  barMeter,
  emptyState,
  groupAvatar,
  icon,
  pill,
  progress,
  sectionHeading,
} from '../components.js';
import { postureLabel, riskLabel, boardTone } from '../labels.js';

function renderGroupHero(state, player) {
  const group = player.group;
  const country = COUNTRY_BY_ID[group.countryId];
  const board = boardStatus(state);
  return `<section class="group-hero">
    <div class="group-profile">
      <div class="group-profile__top">
        ${groupAvatar(group, 'large')}
        <div class="group-profile__identity">
          <span class="eyebrow">FAMILY-CONTROLLED · ${escapeHtml(group.styleName)}</span>
          <h2>${escapeHtml(group.name)}</h2>
          <p>${escapeHtml(group.philosophy)}</p>
        </div>
        <span class="rank-seal"><small>全球排名</small><strong>#${player.rank ?? '—'}</strong></span>
      </div>
      <div class="group-profile__meta">
        <span>${icon('pin', { size: 13 })} ${escapeHtml(country?.shortName ?? '')} · ${escapeHtml(group.regionId ? state.world.regions[group.regionId]?.name ?? '' : '')}</span>
        <span>${icon('calendar', { size: 13 })} 创立于 ${group.foundedYear} 年</span>
        <span>${icon('user', { size: 13 })} 董事长 ${escapeHtml(state.player.family.members.find((member) => member.id === state.player.chairmanId)?.name ?? group.ceo)}</span>
        <span>${icon('shield', { size: 13 })} 家族第 ${state.player.generation} 代</span>
      </div>
      <div class="group-profile__goal"><span class="eyebrow">LONG-TERM MANDATE</span><p>${escapeHtml(group.goal)}</p></div>
    </div>
    <div class="group-capital-card">
      <span class="eyebrow">CAPITAL POSITION</span>
      <div class="group-capital-card__value"><strong>${formatMoney(player.netWorth)}</strong><span>集团净值</span></div>
      <div class="group-capital-card__chart">${areaChart(
        player.history.map((entry) => ({ x: entry.tick, y: entry.valuation, label: `${entry.year}.${String(entry.month).padStart(2, '0')}` })),
        { width: 360, height: 130, color: 'var(--gold)', labels: false, yFormatter: (value) => formatMoney(value, { decimals: 1 }) },
      )}</div>
      <div class="capital-split">
        <span><small>现金</small>${formatMoney(player.cash)}</span>
        <span><small>公司价值</small>${formatMoney(group.marketValueOfCompanies ?? 0)}</span>
        <span><small>负债</small>${formatMoney(player.debt)}</span>
      </div>
    </div>
    <div class="group-board-card">
      <div class="group-board-card__head"><span class="eyebrow">BOARD CONFIDENCE</span>${pill(board.label, board.tone === 'positive' ? 'positive' : board.tone === 'warning' ? 'warning' : board.tone === 'negative' ? 'negative' : 'neutral')}</div>
      <strong class="group-board-card__score">${formatNumber(player.boardConfidence, 0)}<small>/100</small></strong>
      <div class="board-meter">${progress(player.boardConfidence / 100, { tone: boardTone(player.boardConfidence) === 'negative' ? 'red' : 'gold' })}</div>
      <p>${boardConfidenceAdvice(player.boardConfidence)}</p>
      <div class="group-board-card__actions">
        <button class="button button--small button--outline" data-action="open-strategy">${icon('sliders', { size: 14 })} 调整战略</button>
        <button class="button button--small button--ghost" data-action="open-loan">${icon('bank', { size: 14 })} 融资</button>
      </div>
    </div>
  </section>`;
}

function boardConfidenceAdvice(confidence) {
  if (confidence >= 72) return '董事会认可当前资本配置。你拥有较大的战略空间。';
  if (confidence >= 52) return '董事会保持观望。稳定的现金流与明确里程碑能赢得更多授权。';
  if (confidence >= 30) return '董事会对杠杆与回报存在分歧。重大资本开支需谨慎。';
  return '董事会高度不信任。先恢复盈利、降低负债，否则重大决策可能被否决。';
}

function renderBoard(state) {
  const board = boardOverview(state);
  if (!board) return '';
  return `<section class="panel group-board-panel">
    <div class="panel-head">
      <div><span class="eyebrow">BOARD OF DIRECTORS · ${escapeHtml(board.mode.name)}</span><h2>董事会</h2></div>
      <span class="panel-head__meta">信心 ${formatNumber(board.confidence, 0)} / 100 · ${board.motions.filter((motion) => motion.approved).length} 项通过</span>
    </div>
    <div class="board-mode-row">
      ${['self', 'advisor', 'board'].map((mode) => `<button class="board-mode ${board.mode.id === mode ? 'is-active' : ''}" data-action="set-board-mode" data-mode="${mode}">${mode === 'self' ? '董事长自行决定' : mode === 'advisor' ? 'AI 顾问建议' : '董事会审批'}</button>`).join('')}
    </div>
    <div class="director-grid">
      ${board.directors.map((director) => `<div class="director-card">
        <span class="director-card__avatar">${escapeHtml(director.name.slice(0, 1))}</span>
        <div><strong>${escapeHtml(director.name)}</strong><small>${escapeHtml(director.roleName)} · ${director.appointedYear} 年加入</small>
          <div class="director-skills"><span>能力 ${director.ability}</span><span>风偏 ${director.riskTolerance}</span><span>忠诚 ${director.loyalty}</span></div>
        </div>
      </div>`).join('')}
    </div>
    <div class="board-motion-list">
      ${board.motions.length
        ? board.motions.slice(0, 4).map((motion) => `<div class="board-motion ${motion.approved ? 'is-approved' : 'is-rejected'}">
            <span>${motion.year}.${String(motion.month).padStart(2, '0')}</span>
            <div><strong>${escapeHtml(motion.title)}</strong><small>${motion.yes}:${motion.no} · ${formatMoney(motion.amount)}</small></div>
            ${pill(motion.approved ? '通过' : '否决', motion.approved ? 'positive' : 'negative')}
          </div>`).join('')
        : `<div class="inline-callout">${icon('info', { size: 14 })} 当前为${escapeHtml(board.mode.name)}模式。重大收购、融资和战略转型会在达到门槛时进入董事会表决。</div>`}
    </div>
  </section>`;
}

function renderManagement(state) {
  const management = managementOverview(state);
  if (!management) return '';
  return `<section class="panel management-panel">
    <div class="panel-head">
      <div><span class="eyebrow">ORGANIZATION CAPACITY</span><h2>集团管理能力</h2></div>
      ${pill(management.utilization > 1 ? '超负荷' : management.utilization > 0.8 ? '紧张' : '健康', management.utilization > 1 ? 'negative' : management.utilization > 0.8 ? 'warning' : 'positive')}
    </div>
    <div class="management-big">
      <div><span>管理负荷</span><strong>${formatPercent(management.utilization, 0)}</strong><small>跨度 ${formatNumber(management.span, 1)} / 容量 ${formatNumber(management.capacity, 1)}</small></div>
      <div>${progress(Math.min(1, management.utilization), { tone: management.utilization > 1 ? 'red' : 'gold' })}<small>${management.companies ?? 0} 家公司 · ${management.countries ?? 0} 个国家 · ${management.regions ?? 0} 个区域</small></div>
    </div>
    <div class="management-metrics">
      <div><span>行政与总部成本</span><strong>${formatMoney(management.overhead ?? 0)} / 月</strong></div>
      <div><span>协调摩擦</span><strong>${formatPercent(management.coordinationPenalty ?? 0, 1)}</strong></div>
      <div><span>区域总部</span><strong>${management.regionalHQs?.length ?? 0} 个</strong></div>
      <div><span>管理系统</span><strong>${escapeHtml(management.system?.name ?? '基础系统')}</strong></div>
    </div>
    <div class="management-actions">
      <button class="button button--small button--outline" data-action="open-hq">${icon('building', { size: 14 })} 建设区域总部</button>
      <button class="button button--small button--ghost" data-action="upgrade-management">${icon('gear', { size: 14 })} 升级管理系统</button>
      <button class="button button--small button--ghost" data-action="hire-executive">${icon('user', { size: 14 })} 聘请高管</button>
    </div>
    <p class="muted">集团越大，协调与信息成本越高。区域总部、管理系统与高管团队可以提高管理容量，但不能消除扩张的代价。</p>
  </section>`;
}

function renderFinancials(state, player) {
  const group = player.group;
  const monthly = group.monthly ?? {};
  const showTax = ruleEnabled(state, 'corporateTax');
  const showLoans = ruleEnabled(state, 'bankLoans');
  return `<section class="panel group-financials">
    <div class="panel-head">
      <div><span class="eyebrow">CONSOLIDATED STATEMENTS</span><h2>集团财务简报</h2></div>
      <span class="panel-head__meta">月度 · 金元</span>
    </div>
    <div class="financial-layout">
      <div class="financial-statement">
        <div class="statement-head"><span>损益表 · 当月</span><span>金额</span><span>年化</span></div>
        <div class="statement-row statement-row--strong"><span>营业收入</span><strong>${formatMoney(monthly.revenue ?? 0)}</strong><span>${formatMoney(player.annualizedRevenue)}</span></div>
        <div class="statement-row"><span>可变成本</span><strong>−${formatMoney(monthly.variableCosts ?? 0)}</strong><span>—</span></div>
        <div class="statement-row"><span>固定成本与总部</span><strong>−${formatMoney((monthly.fixedCosts ?? 0) + (monthly.overhead ?? 0))}</strong><span>—</span></div>
        <div class="statement-row"><span>品牌与研发</span><strong>−${formatMoney((monthly.marketing ?? 0) + (monthly.rnd ?? 0))}</strong><span>—</span></div>
        <div class="statement-row"><span>物流与关税</span><strong>−${formatMoney((monthly.logistics ?? 0) + (monthly.tariff ?? 0))}</strong><span>—</span></div>
        <div class="statement-row"><span>利息支出</span><strong>−${formatMoney((monthly.interest ?? 0) + (monthly.companyInterest ?? 0))}</strong><span>—</span></div>
        ${(monthly.fx ?? 0) !== 0 ? `<div class="statement-row"><span>汇兑损益</span><strong class="${(monthly.fx ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(monthly.fx, { sign: true })}</strong><span>—</span></div>` : ''}
        ${showTax ? `<div class="statement-row"><span>企业所得税</span><strong>−${formatMoney(monthly.tax ?? 0)}</strong><span>—</span></div>` : ''}
        <div class="statement-row statement-row--profit"><span>净利润</span><strong class="${(monthly.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(monthly.profit ?? 0)}</strong><span>${formatMoney(player.annualizedProfit)}</span></div>
        <div class="statement-row statement-row--muted"><span>上月分红回流</span><strong>${formatMoney(monthly.dividends ?? 0)}</strong><span>内部</span></div>
      </div>
      <div class="balance-sheet">
        <div class="statement-head"><span>资产负债表</span><span>金额</span></div>
        <div class="balance-bar"><span class="balance-bar__equity" style="width:${Math.min(100, (group.equity / Math.max(1, group.assets)) * 100)}%"></span><span class="balance-bar__debt" style="width:${Math.min(100, (group.liabilities / Math.max(1, group.assets)) * 100)}%"></span></div>
        <div class="balance-row"><span>总资产</span><strong>${formatMoney(player.assets)}</strong></div>
        <div class="balance-row"><span>总负债</span><strong>${formatMoney(player.liabilities)}</strong></div>
        <div class="balance-row"><span>账面权益</span><strong>${formatMoney(group.equity ?? 0)}</strong></div>
        <div class="balance-row"><span>市场估值</span><strong>${formatMoney(player.netWorth)}</strong></div>
        <div class="balance-row"><span>集团层面负债</span><strong>${formatMoney(player.debt)}</strong></div>
        <div class="balance-row"><span>净负债率</span><strong>${formatPercent(player.debtRatio, 1)}</strong></div>
        <div class="balance-note">${icon('info', { size: 13 })} 估值包含市场对盈利与品牌的定价，因此可能高于账面权益。</div>
      </div>
    </div>
  </section>`;
}

function renderStrategy(state, player) {
  const options = strategyOptions();
  const strategy = state.player.strategy;
  return `<section class="panel group-strategy">
    <div class="panel-head">
      <div><span class="eyebrow">CAPITAL ALLOCATION</span><h2>集团战略</h2></div>
      <button class="text-button" data-action="open-strategy">调整 ${icon('sliders', { size: 13 })}</button>
    </div>
    <div class="strategy-pill-row">
      <button class="strategy-choice ${strategy.posture === 'growth' ? 'is-active' : ''}" data-action="set-posture" data-posture="growth"><strong>增长优先</strong><small>扩大规模与市场份额</small></button>
      <button class="strategy-choice ${strategy.posture === 'balanced' ? 'is-active' : ''}" data-action="set-posture" data-posture="balanced"><strong>均衡经营</strong><small>规模、利润与风险并重</small></button>
      <button class="strategy-choice ${strategy.posture === 'profit' ? 'is-active' : ''}" data-action="set-posture" data-posture="profit"><strong>利润优先</strong><small>提高分红与现金储备</small></button>
      <button class="strategy-choice ${strategy.posture === 'innovation' ? 'is-active' : ''}" data-action="set-posture" data-posture="innovation"><strong>创新驱动</strong><small>提高研发与品牌投入</small></button>
    </div>
    <div class="strategy-controls">
      <label class="strategy-range">
        <span><strong>家族分红率</strong><small>从公司利润中回流集团的比例</small></span>
        <input type="range" class="range-input" min="0" max="60" step="1" value="${Math.round((strategy.dividendRate ?? 0.15) * 100)}" data-strategy-range="dividendRate" />
        <b>${Math.round((strategy.dividendRate ?? 0.15) * 100)}%</b>
      </label>
      <label class="strategy-range">
        <span><strong>风险偏好</strong><small>影响融资与董事会容忍度</small></span>
        <input type="range" class="range-input" min="0" max="100" step="1" value="${Math.round((strategy.riskAppetite ?? 0.5) * 100)}" data-strategy-range="riskAppetite" />
        <b>${formatNumber((strategy.riskAppetite ?? 0.5) * 100, 0)}</b>
      </label>
    </div>
    <button class="button button--small button--outline strategy-save" data-action="save-strategy">${icon('check', { size: 13 })} 应用战略参数</button>
  </section>`;
}

function renderFamily(state) {
  if (!state.player?.family) return '';
  const family = familySummary(state);
  return `<section class="panel family-panel">
    <div class="panel-head">
      <div><span class="eyebrow">FAMILY OFFICE · GENERATION ${state.player.generation}</span><h2>家族理事会</h2></div>
      <span class="panel-head__meta">声望 ${formatNumber(state.player.prestige, 0)} / 100</span>
    </div>
    <div class="family-list">
      ${family.members.map((member) => `<div class="family-member ${member.isChairman ? 'is-chairman' : ''} ${!member.alive ? 'is-deceased' : ''}">
        <span class="family-member__avatar">${member.alive ? member.givenName.slice(0, 1) : '·'}</span>
        <div class="family-member__copy">
          <div><strong>${escapeHtml(member.name)}</strong>${member.isChairman ? pill('董事长', 'gold') : ''}${member.isHeir && !member.isChairman ? pill('继承人', 'neutral') : ''}</div>
          <small>${escapeHtml(member.role)} · ${member.age} 岁 · ${member.alive ? '在世' : '已故'}</small>
          <div class="family-member__stats">
            <span>能力 <b>${member.ability}</b></span><span>忠诚 <b>${member.loyalty}</b></span><span>声望 <b>${member.ambition}</b></span>
          </div>
        </div>
        <span class="family-member__bar">${barMeter({ value: member.ability, max: 100, tone: 'gold' })}</span>
      </div>`).join('')}
    </div>
    <div class="family-note">${icon(ruleEnabled(state, 'familySuccession') ? 'family' : 'info', { size: 14 })} <span>${ruleEnabled(state, 'familySuccession') ? '家族传承已开启：成员会衰老，继承将影响管理层质量与董事会信心。' : '本局未开启家族传承：家族仍存在，但不会发生代际更替。'}</span></div>
  </section>`;
}

function renderObjectives(state) {
  const objectives = currentObjectiveList(state);
  return `<section class="panel group-objectives">
    <div class="panel-head">
      <div><span class="eyebrow">MANDATES</span><h2>长期目标</h2></div>
      <span class="panel-head__meta">${objectives.filter((item) => item.status === 'completed').length} / ${objectives.length} 完成</span>
    </div>
    <div class="objective-list">
      ${objectives.map((objective) => `<div class="objective ${objective.status === 'completed' ? 'is-complete' : ''}">
        <span class="objective__mark">${objective.status === 'completed' ? icon('check', { size: 13 }) : icon('target', { size: 13 })}</span>
        <div class="objective__copy">
          <div class="objective__title"><strong>${escapeHtml(objective.title)}</strong><span>${objective.status === 'completed' ? '已完成' : `${formatPercent(objective.percent, 0)}`}</span></div>
          <p>${escapeHtml(objective.description)}</p>
          ${progress(objective.percent, { tone: objective.status === 'completed' ? 'green' : 'gold' })}
        </div>
      </div>`).join('')}
    </div>
  </section>`;
}

function projectLabel(project) {
  if (project.type === 'new-company') return `筹建 ${project.country?.shortName ?? ''} ${project.industry?.name ?? '新公司'}`;
  if (project.type === 'market-expansion') return `${project.company?.name ?? '企业'}进入${project.country?.shortName ?? ''}`;
  return `${project.company?.name ?? '企业'}产能扩建`;
}

function renderProjects(state) {
  const projects = projectsView(state);
  return `<section class="panel group-projects">
    <div class="panel-head">
      <div><span class="eyebrow">CAPITAL IN MOTION</span><h2>项目管线</h2></div>
      <button class="text-button" data-action="open-build-company">${icon('plus', { size: 13 })} 新项目</button>
    </div>
    ${projects.length
      ? `<div class="project-list">${projects.map((project) => {
          const total = Math.max(1, project.completeTick - project.startedTick);
          const elapsed = 1 - (project.monthsRemaining * 30) / total;
          return `<div class="project-row">
            <span class="project-row__icon">${icon(project.type === 'new-company' ? 'building' : project.type === 'market-expansion' ? 'ship' : 'gear', { size: 16 })}</span>
            <div class="project-row__copy"><strong>${escapeHtml(projectLabel(project))}</strong><small>投入 ${formatMoney(project.investment ?? 0)} · ${project.region?.name ?? ''}</small></div>
            <div class="project-row__timeline">${progress(Math.max(0.04, Math.min(1, elapsed)), { tone: 'gold' })}<span>${project.monthsRemaining} 个月</span></div>
          </div>`;
        }).join('')}</div>`
      : emptyState('没有在建项目', '扩建产能、进入新市场或创办企业，让现金变成未来的现金流。', 'building', '<button class="button button--small button--primary" data-action="open-build-company">开一个新项目</button>')}
  </section>`;
}

function renderRelations(state) {
  const relations = groupRelations(state);
  const alliances = (state.world.alliances ?? []).filter(
    (alliance) => alliance.a === state.player.groupId || alliance.b === state.player.groupId,
  );
  return `<section class="panel group-relations">
    <div class="panel-head">
      <div><span class="eyebrow">RELATIONSHIPS</span><h2>商业关系</h2></div>
      <div class="relation-actions">
        <button class="text-button" data-action="open-equity-swap">${icon('exchange', { size: 13 })} 股权互换</button>
        <button class="text-button" data-action="open-alliance">${icon('handshake', { size: 13 })} 寻求联盟</button>
      </div>
    </div>
    ${!ruleEnabled(state, 'businessAlliances') ? `<div class="inline-callout">${icon('info', { size: 14 })} 本局未开启商业联盟；关系仍会影响收购态度。</div>` : ''}
    <div class="ally-list">
      ${alliances.length ? alliances.map((alliance) => {
        const otherId = alliance.a === state.player.groupId ? alliance.b : alliance.a;
        const other = state.world.groups[otherId];
        return other ? `<div class="ally-row">${groupAvatar(other, 'tiny')}<span><strong>${escapeHtml(other.name)}</strong><small>联盟成员 · ${alliance.sinceYear} 年起</small></span>${pill('联盟', 'positive')}</div>` : '';
      }).join('') : `<p class="muted">尚未缔结任何商业联盟。</p>`}
    </div>
    <div class="relations-list">
      ${relations.slice(0, 5).map((entry) => `<div class="relation-row">
        ${groupAvatar(entry.group, 'tiny')}
        <span><strong>${escapeHtml(entry.group.name)}</strong><small>${escapeHtml(entry.group.styleName)} · ${COUNTRY_BY_ID[entry.group.countryId]?.shortName ?? ''}</small></span>
        <span class="relation-row__sentiment ${entry.value > 20 ? 'positive' : entry.value < -10 ? 'negative' : 'neutral'}">${entry.value > 0 ? '+' : ''}${formatNumber(entry.value, 0)}</span>
      </div>`).join('')}
    </div>
  </section>`;
}

function renderDebtPanel(state, player) {
  const capacity = maxBorrowing(state);
  return `<section class="panel debt-panel">
    <div class="panel-head">
      <div><span class="eyebrow">TREASURY</span><h2>资金与债务</h2></div>
      ${ruleEnabled(state, 'bankLoans') ? pill('银行授信可用', 'positive') : pill('贷款已关闭', 'neutral')}
    </div>
    <div class="debt-numbers">
      <div><span>集团现金</span><strong>${formatMoney(player.cash)}</strong></div>
      <div><span>集团债务</span><strong>${formatMoney(player.debt)}</strong></div>
      <div><span>可新增授信</span><strong>${formatMoney(capacity)}</strong></div>
      <div><span>月度利息</span><strong>${formatMoney((player.group.monthly?.interest ?? 0) + (player.group.monthly?.companyInterest ?? 0))}</strong></div>
    </div>
    ${ruleEnabled(state, 'bankLoans') ? `<div class="debt-actions">
      <button class="button button--small button--outline" data-action="open-loan">${icon('bank', { size: 14 })} 申请贷款</button>
      <button class="button button--small button--ghost" data-action="open-repay">${icon('arrowDown', { size: 14 })} 提前还款</button>
      <span>借款会提高杠杆与月度利息，但可抓住时间敏感的机会。</span>
    </div>` : `<div class="inline-callout">${icon('info', { size: 14 })} 本局关闭了银行贷款，现有负债仍需偿付，但不能新增借款。</div>`}
  </section>`;
}

function renderActionLog(state) {
  const actions = (state.player.actions ?? []).slice(0, 6);
  if (!actions.length) return '';
  return `<section class="panel action-log">
    <div class="panel-head">
      <div><span class="eyebrow">EXECUTIVE LOG</span><h2>董事长行动记录</h2></div>
    </div>
    <div class="executive-log">
      ${actions.map((action) => `<div class="executive-log__row">
        <span>${action.year}.${String(action.month).padStart(2, '0')}</span>
        <strong>${escapeHtml(action.label)}</strong>
        <small>${escapeHtml(action.detail ?? '')}</small>
      </div>`).join('')}
    </div>
  </section>`;
}

export function renderGroup(state) {
  const player = playerSnapshot(state);
  if (!player) return emptyState('数据缺失', '无法读取玩家集团。', 'alert');
  return `<div class="view view--group">
    <header class="page-head">
      <div>
        <span class="eyebrow">FAMILY OFFICE · ${escapeHtml(state.config.basic.gameName)}</span>
        <h1>集团总部</h1>
        <p>把家族的名字、资本结构与长期野心放在同一张桌子上审视。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>治理模式</small><strong>${escapeHtml(player.group.styleName)}</strong></span>
        <button class="button button--outline button--small" data-action="open-build-company">${icon('plus', { size: 14 })} 新设企业</button>
      </div>
    </header>
    ${renderGroupHero(state, player)}
    ${renderBoard(state)}
    <div class="group-dashboard-grid">
      ${renderStrategy(state, player)}
      ${renderFamily(state)}
    </div>
    ${renderFinancials(state, player)}
    <div class="group-bottom-grid">
      ${renderManagement(state)}
      ${renderProjects(state)}
    </div>
    <div class="group-bottom-grid">
      ${renderObjectives(state)}
      ${renderDebtPanel(state, player)}
    </div>
    <div class="group-bottom-grid group-bottom-grid--even">
      ${renderRelations(state)}
      ${renderActionLog(state)}
    </div>
  </div>`;
}
