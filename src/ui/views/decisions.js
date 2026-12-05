/**
 * 决策事件 UI：首页待办卡片、事件页历史、选择弹窗。
 */
import { escapeHtml, formatMoney } from '../../core/format.js';
import { decisionDefinition, decisionContext, decisionLog, pendingDecisionEvents } from '../../sim/decisions.js';
import { icon, pill } from '../components.js';

function choiceCost(choice) {
  return Math.max(0, choice.cost ?? 0);
}

export function renderDecisionChoiceButtons(state, instance, { compact = false } = {}) {
  const definition = decisionDefinition(instance);
  const group = state.world.groups[state.player.groupId];
  if (!definition) return '';
  return `<div class="decision-choices ${compact ? 'decision-choices--compact' : ''}">${definition.choices.map((choice) => {
    const cost = choiceCost(choice);
    const disabled = cost > (group?.cash ?? 0);
    return `<button class="decision-choice ${choice.risk ? 'is-risky' : ''}" data-action="resolve-decision" data-decision-id="${escapeHtml(instance.id)}" data-choice-id="${escapeHtml(choice.id)}" ${disabled ? 'disabled' : ''}>
      <span class="decision-choice__label">${escapeHtml(choice.label)}${choice.risk ? ` ${pill('有风险', 'warning')}` : ''}</span>
      <small>${escapeHtml(choice.description ?? '')}</small>
      <em>${cost > 0 ? formatMoney(cost) : '不直接花费现金'}</em>
    </button>`;
  }).join('')}</div>`;
}

export function renderDecisionCard(state, instance) {
  const definition = decisionDefinition(instance);
  if (!definition) return '';
  const context = decisionContext(state, instance);
  const group = state.world.groups[state.player.groupId];
  const text = typeof definition.text === 'function' ? definition.text(context, state) : definition.text;
  const pending = pendingDecisionEvents(state).length;
  return `<article class="decision-card decision-card--${definition.tone ?? 'neutral'}">
    <div class="decision-card__head">
      <span class="eyebrow">${escapeHtml(definition.eyebrow)} · DECISION</span>
      <span class="decision-card__age">${Math.max(0, Math.floor((state.clock.tick - instance.createdTick) / 30))} 个月未决</span>
    </div>
    <h3>${escapeHtml(definition.title)}</h3>
    <p>${escapeHtml(text)}</p>
    ${context.company ? `<div class="decision-card__target">${icon('building', { size: 12 })} ${escapeHtml(context.company.name)}</div>` : ''}
    ${context.rival ? `<div class="decision-card__target">${icon('nodes', { size: 12 })} 关注对象：${escapeHtml(context.rival.name)}</div>` : ''}
    <div class="decision-card__footer">${pill(`${pending} 项待决策`, pending > 1 ? 'warning' : 'neutral')}<span>现金 ${formatMoney(group?.cash ?? 0)}</span></div>
    ${renderDecisionChoiceButtons(state, instance)}
  </article>`;
}

export function renderDecisionQueue(state, { limit = 3 } = {}) {
  const pending = pendingDecisionEvents(state).slice(0, limit);
  if (!pending.length) {
    return `<div class="decision-empty"><span>${icon('check', { size: 16 })}</span><div><strong>桌面暂时清空</strong><p>没有需要你拍板的商业事件。市场仍在运转；下一个机会或麻烦也许就在下个月。</p></div></div>`;
  }
  return `<div class="decision-queue">${pending.map((instance) => renderDecisionCard(state, instance)).join('')}</div>`;
}

export function renderDecisionHistory(state) {
  const entries = decisionLog(state).slice(0, 8);
  if (!entries.length) return '<p class="muted">还没有拍板记录。待决策事件会显示在集团总览和事件页。</p>';
  return `<div class="decision-history">${entries.map((entry) => `<div>
    <span class="eyebrow">${entry.year} · ${escapeHtml(entry.title)}</span>
    <strong>${escapeHtml(entry.choiceLabel)}</strong>
    <small>${escapeHtml(entry.outcome)}${entry.cost > 0 ? ` · 花费 ${formatMoney(entry.cost)}` : ''}</small>
  </div>`).join('')}</div>`;
}
