/**
 * 董事会：成员、专业能力、风险偏好、待审批事项与历史决议。
 */
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { BOARD_ROLES } from '../../data/economy.js';
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { boardOverview } from '../../sim/board.js';
import { automationOverview } from '../../sim/automation.js';
import { emptyState, icon, pill, progress } from '../components.js';
import { countryCrest } from '../branding.js';

function interestLabel(interest) {
  return { prudence: '财务审慎', growth: '增长与投资', efficiency: '效率与成本', stability: '组织稳定', control: '控制权与治理' }[interest] ?? '综合';
}

function directorCard(director, role) {
  return `<article class="director-detail-card">
    <div class="director-detail-card__head"><span class="director-detail-card__avatar">${escapeHtml(director.name.slice(0, 1))}</span><div><span class="eyebrow">${escapeHtml(role.name)} · ${director.appointedYear} 年加入</span><h3>${escapeHtml(director.name)}</h3><p>${escapeHtml(role.description)}</p></div>${pill(director.ability >= 70 ? '高能力' : director.ability >= 50 ? '稳健' : '待成长', director.ability >= 70 ? 'positive' : director.ability >= 50 ? 'neutral' : 'warning')}</div>
    <div class="director-stat-grid"><div><span>专业能力</span><strong>${director.ability}</strong>${progress(director.ability / 100, { tone: 'gold' })}</div><div><span>管理能力</span><strong>${director.management}</strong>${progress(director.management / 100, { tone: 'green' })}</div><div><span>风险偏好</span><strong>${director.riskTolerance}</strong>${progress(director.riskTolerance / 100, { tone: director.riskTolerance > 60 ? 'red' : 'green' })}</div><div><span>忠诚度</span><strong>${director.loyalty}</strong>${progress(director.loyalty / 100, { tone: 'gold' })}</div></div>
    <div class="director-interest"><span>利益倾向</span><strong>${escapeHtml(interestLabel(director.interest))}</strong></div>
    <div class="director-actions"><button class="button button--small button--outline" data-action="open-director" data-role-id="${role.id}">${icon('exchange', { size: 12 })} 更换</button><button class="button button--small button--ghost" data-action="dismiss-director" data-director-id="${director.id}">解聘</button></div>
  </article>`;
}

function motionRow(motion) {
  return `<article class="motion-row"><div class="motion-row__head"><div><span class="eyebrow">${motion.year}.${String(motion.month).padStart(2, '0')} · ${escapeHtml(motion.type.toUpperCase())}</span><strong>${escapeHtml(motion.title)}</strong></div><span class="${motion.approved ? 'positive' : 'negative'}">${motion.approved ? '通过' : '否决'} · ${motion.yes}:${motion.no}</span></div><p>${escapeHtml(motion.advice ?? '')}</p><div class="motion-votes">${(motion.votes ?? []).map((vote) => `<span class="motion-vote motion-vote--${vote.vote}"><b>${escapeHtml(vote.roleName ?? '')}</b><small>${escapeHtml(vote.directorName ?? '')}</small><em>${vote.vote === 'yes' ? '赞成' : '反对'} · ${formatNumber(vote.score * 100, 0)}</em></span>`).join('')}</div></article>`;
}

export function renderBoard(state) {
  const board = boardOverview(state);
  if (!board) return emptyState('董事会尚未初始化', '进入游戏后会自动建立董事会。', 'board');
  const automation = automationOverview(state);
  const group = state.world.groups[state.player.groupId];
  const country = COUNTRY_BY_ID[group?.countryId];
  const mode = board.mode;
  const pending = automation?.pendingRecommendations ?? [];
  const motions = board.motions ?? [];
  const byRole = new Map(board.directors.map((director) => [director.roleId, director]));
  return `<div class="view view--board">
    <header class="page-head"><div><span class="eyebrow">BOARD OF DIRECTORS · ${escapeHtml(mode.name)}</span><h1>董事会</h1><p>董事不是数字。每个人有自己的能力、风险偏好和利益倾向；重大事项需要他们的同意。</p></div><div class="page-head__meta"><span class="page-stat"><small>董事会信心</small><strong>${formatNumber(board.confidence, 0)} / 100</strong></span><span class="page-stat"><small>董事席位</small><strong>${board.directors.length} / 6</strong></span></div></header>
    <section class="board-hero panel"><div class="board-hero__identity">${countryCrest(country, { size: 'lg' })}<div><span class="eyebrow">${escapeHtml(country?.name ?? '')} · ${escapeHtml(group?.name ?? '')}</span><h2>${escapeHtml(group?.ceo ?? '董事长')} 的董事会</h2><p>${escapeHtml(mode.description)}</p></div></div><div class="board-hero__mode">${['self', 'advisor', 'board'].map((id) => `<button class="board-mode ${mode.id === id ? 'is-active' : ''}" data-action="set-board-mode" data-mode="${id}">${id === 'self' ? '董事长自行决定' : id === 'advisor' ? 'AI 顾问建议' : '董事会审批'}</button>`).join('')}</div><div class="board-hero__confidence"><span>信心</span><strong>${formatNumber(board.confidence, 0)}</strong>${progress(board.confidence / 100, { tone: 'gold' })}<small>${board.confidence >= 70 ? '董事会支持你的方向' : board.confidence >= 45 ? '存在需要解释的分歧' : '董事会正在失去耐心'}</small></div></section>
    <div class="board-main-grid">
      <section class="panel board-directors-panel"><div class="panel-head"><div><span class="eyebrow">THE TABLE</span><h2>董事成员</h2></div><span class="panel-head__meta">点击更换或解聘 · 空缺可补选</span></div><div class="director-detail-grid">${BOARD_ROLES.map((role) => byRole.has(role.id) ? directorCard(byRole.get(role.id), role) : `<article class="director-detail-card is-vacant"><div class="director-detail-card__head"><span class="director-detail-card__avatar">＋</span><div><span class="eyebrow">${escapeHtml(role.name)} · VACANT</span><h3>席位空缺</h3><p>${escapeHtml(role.description)}</p></div>${pill('空缺', 'warning')}</div><div class="director-actions"><button class="button button--small button--primary" data-action="open-director" data-role-id="${role.id}">任命董事</button></div></article>`).join('')}</div></section>
      <aside class="board-side"><section class="panel board-pending-panel"><div class="panel-head"><div><span class="eyebrow">WAITING FOR THE TABLE</span><h2>待审批事项</h2></div><span class="panel-head__meta">${pending.length} 项</span></div>${pending.length ? `<div class="board-pending-list">${pending.slice(0, 5).map((item) => `<div><span class="eyebrow">${escapeHtml(item.ruleName ?? '自动建议')}</span><strong>${escapeHtml(item.title)}</strong><small>${formatMoney(item.amount ?? 0)} · ${escapeHtml(item.summary ?? '')}</small></div>`).join('')}</div>` : '<p class="muted">目前没有需要董事会表决的事项。</p>'}<button class="text-button" data-action="navigate" data-view="strategy">打开自动化审批中心 ${icon('arrowRight', { size: 12 })}</button></section><section class="panel board-report-panel"><div class="panel-head"><div><span class="eyebrow">CHAIRMAN\'S BRIEF</span><h2>董事会报告</h2></div></div><p>集团估值 ${formatMoney(group?.valuation ?? 0)}，净负债率 ${formatPercent((group?.debt ?? 0) / Math.max(1, group?.valuation ?? 1), 1)}。${board.confidence >= 60 ? '当前治理结构支持继续扩张；财务董事要求保留至少两个月现金支出。' : '当前董事会更关注现金流与风险；建议先修复利润与负债，再提出大型资本计划。'}</p><div class="board-report-stats"><div><span>集团现金</span><strong>${formatMoney(group?.cash ?? 0)}</strong></div><div><span>集团负债</span><strong>${formatMoney(group?.debt ?? 0)}</strong></div><div><span>历史议案</span><strong>${motions.length}</strong></div></div></section></aside>
    </div>
    <section class="panel board-motions-panel"><div class="panel-head"><div><span class="eyebrow">MINUTES · DECISIONS</span><h2>历史决议</h2></div><span class="panel-head__meta">最近 ${Math.min(8, motions.length)} 项</span></div>${motions.length ? `<div class="motion-list">${motions.slice(0, 8).map(motionRow).join('')}</div>` : emptyState('还没有重大议案', '当你发起大型收购、融资、建厂或战略调整，董事会记录会出现在这里。', 'board')}</section>
  </div>`;
}
