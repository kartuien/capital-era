/**
 * 任务、家族传承与成就：长期经营的目标层。
 */
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { achievementSummary } from '../../sim/achievements.js';
import { FAMILY_SKILLS, familySummary } from '../../sim/family.js';
import { currentObjectiveList, playerSnapshot } from '../../sim/selectors.js';
import { ruleEnabled } from '../../data/settings.js';
import { emptyState, icon, pill, progress, statCard } from '../components.js';

const OBJECTIVE_GROUPS = Object.freeze([
  { id: 'short', label: '短期目标', hint: '让集团先站稳', prefix: '短期' },
  { id: 'mid', label: '中期目标', hint: '成为一方势力', prefix: '中期' },
  { id: 'long', label: '长期目标', hint: '决定你被记住的方式', prefix: '长期' },
]);

function objectiveGroup(objective) {
  const category = objective.category ?? '';
  if (category.startsWith('短期')) return 'short';
  if (category.startsWith('长期')) return 'long';
  return 'mid';
}

function objectiveRow(objective) {
  const completed = objective.status === 'completed';
  const value = objective.metric === 'profitGrowth'
    ? formatPercent(objective.progress, 1)
    : formatNumber(objective.progress, 1);
  return `<article class="objective-row ${completed ? 'is-done' : ''}">
    <div class="objective-row__icon">${icon(completed ? 'check' : 'target', { size: 16 })}</div>
    <div class="objective-row__copy"><div><strong>${escapeHtml(objective.title)}</strong><span class="${completed ? 'positive' : 'neutral'}">${completed ? '已完成' : '进行中'}</span></div><p>${escapeHtml(objective.description)}</p><div class="objective-row__bar">${progress(objective.percent, { tone: completed ? 'green' : 'gold' })}<small>${value} / ${formatNumber(objective.target, 1)}</small></div></div>
    <span class="objective-row__reward">${escapeHtml(objective.reward ?? '')}</span>
  </article>`;
}

function familyPanel(state) {
  if (!ruleEnabled(state, 'familySuccession')) {
    return `<section class="panel family-panel"><div class="panel-head"><div><span class="eyebrow">FAMILY & SUCCESSION</span><h2>家族传承</h2></div>${pill('本局未开启', 'neutral')}</div>${emptyState('家族传承未开启', '这一局只经营企业，不处理继承、培养与世代交接。若想体验长期家族系统，请在新世界规则中开启它。', 'family')}</section>`;
  }
  const family = familySummary(state);
  const heirId = family.heirId;
  return `<section class="panel family-panel">
    <div class="panel-head"><div><span class="eyebrow">FAMILY & SUCCESSION · GENERATION ${family.generation}</span><h2>家族与继承</h2></div><span class="panel-head__meta">家族资产 ${formatMoney(family.assets)}</span></div>
    <div class="family-headline"><div><strong>${escapeHtml(family.chairman?.name ?? '董事长')}</strong><small>董事长 · 年龄 ${family.chairman?.age ?? '—'} · 声望 ${formatNumber(family.prestige, 0)}</small></div><div><span class="eyebrow">HEIR APPARENT</span><strong>${escapeHtml(family.nextCandidate?.name ?? '尚未指定')}</strong><small>${family.nextCandidate ? `管理 ${family.nextCandidate.skills?.management ?? family.nextCandidate.ability}` : '指定一名继承人，避免权力真空'}</small></div><button class="button button--outline button--small" data-action="set-heir" data-member-id="${escapeHtml(family.nextCandidate?.id ?? '')}" ${family.nextCandidate ? '' : 'disabled'}>${icon('crown', { size: 13 })} 确认继承人</button></div>
    <div class="family-grid">${family.members.filter((member) => member.alive).map((member) => {
      const isHeir = member.id === heirId;
      const skills = member.skills ?? {};
      return `<article class="family-member ${isHeir ? 'is-heir' : ''} ${member.isChairman ? 'is-chairman' : ''}">
        <div class="family-member__head"><span class="family-member__avatar">${escapeHtml((member.name ?? '?').slice(0, 1))}</span><div><strong>${escapeHtml(member.name)}${member.isChairman ? ` ${pill('董事长', 'gold')}` : ''}${isHeir ? ` ${pill('继承人', 'positive')}` : ''}</strong><small>${escapeHtml(member.role)} · ${member.age} 岁 · 能力 ${member.ability}</small></div></div>
        <div class="family-skills">${FAMILY_SKILLS.map((skill) => `<div><span>${skill.label}</span><strong>${skills[skill.id] ?? member.ability}</strong>${progress((skills[skill.id] ?? member.ability) / 100, { tone: skill.id === 'management' ? 'gold' : 'neutral' })}</div>`).join('')}</div>
        ${member.id !== family.chairman?.id ? `<div class="family-member__actions"><button class="button button--ghost button--small" data-action="set-heir" data-member-id="${member.id}" ${isHeir ? 'disabled' : ''}>${isHeir ? '当前继承人' : '指定为继承人'}</button>${FAMILY_SKILLS.map((skill) => `<button class="text-button" data-action="train-heir" data-member-id="${member.id}" data-skill="${skill.id}" title="投入现金培养${skill.label}">培养${skill.label}</button>`).join('')}</div>` : ''}
      </article>`;
    }).join('')}</div>
    <div class="family-footnote">${icon('info', { size: 12 })} 继承人的能力组合会影响下一代的集团管理质量、对外合作与风险偏好。每年可以培养一次；关闭家族传承时，本面板不参与模拟。</div>
  </section>`;
}

export function renderMissions(state) {
  const player = playerSnapshot(state);
  const objectives = currentObjectiveList(state);
  const achievements = achievementSummary(state);
  const completedObjectives = objectives.filter((item) => item.status === 'completed');
  const family = familySummary(state);
  return `<div class="view view--missions">
    <header class="page-head"><div><span class="eyebrow">MISSIONS & LEGACY · ${escapeHtml(player.group.name)}</span><h1>任务与成就</h1><p>短期目标让集团向前，成就记录你如何改变这个世界。两者都来自真实状态，不是签到奖励。</p></div><div class="page-head__meta"><span class="page-stat"><small>目标完成</small><strong>${completedObjectives.length} / ${objectives.length}</strong></span><span class="page-stat"><small>成就解锁</small><strong>${achievements.unlockedCount} / ${achievements.total}</strong></span></div></header>
    <div class="mission-kpi-grid">${statCard({ label: '集团净值', value: formatMoney(player.netWorth), meta: `全球第 ${player.rank ?? '—'} 位`, iconName: 'vault' })}${statCard({ label: '目标进度', value: `${Math.round((objectives.reduce((total, item) => total + item.percent, 0) / Math.max(1, objectives.length)) * 100)}%`, meta: `${objectives.length} 项目标`, iconName: 'target' })}${statCard({ label: '成就完成度', value: `${Math.round(achievements.completion * 100)}%`, meta: `${achievements.unlockedCount} 项已解锁`, iconName: 'sparkle' })}${statCard({ label: '家族世代', value: `第 ${player.family?.generation ?? 1} 代`, meta: `家族资产 ${formatMoney(family.assets)}`, iconName: 'family' })}</div>
    <div class="missions-main-grid"><section class="panel mission-objectives-panel"><div class="panel-head"><div><span class="eyebrow">STRATEGIC OBJECTIVES · SHORT / MID / LONG</span><h2>当前目标</h2></div><span class="panel-head__meta">自动跟踪 · 达成后写入档案</span></div>
      ${objectives.length ? `<div class="objective-groups">${OBJECTIVE_GROUPS.map((group) => { const items = objectives.filter((objective) => objectiveGroup(objective) === group.id); return items.length ? `<div class="objective-group"><div class="objective-group__head"><strong>${group.label}</strong><span>${group.hint}</span><em>${items.filter((item) => item.status === 'completed').length}/${items.length}</em></div><div class="objective-list">${items.map(objectiveRow).join('')}</div></div>` : ''; }).join('')}</div>` : emptyState('暂时没有新目标', '推进时间与经营，系统会根据集团阶段生成新的战略目标。', 'target')}
    </section><aside class="panel mission-achievements-panel"><div class="panel-head"><div><span class="eyebrow">ACHIEVEMENT ARCHIVE</span><h2>成就档案</h2></div><span class="panel-head__meta">${achievements.unlockedCount} / ${achievements.total}</span></div><div class="achievement-grid">${achievements.items.map((achievement) => `<div class="achievement-card ${achievement.unlocked ? 'is-unlocked' : ''}"><span class="achievement-card__icon">${icon(achievement.icon ?? 'sparkle', { size: 18 })}</span><div><strong>${escapeHtml(achievement.name)}</strong><p>${escapeHtml(achievement.description)}</p>${achievement.unlocked ? `<small>${achievement.unlockedAt?.year ?? ''} 年解锁</small>` : '<small>尚未解锁</small>'}</div>${achievement.unlocked ? '<span class="pill pill--gold">已解锁</span>' : ''}</div>`).join('')}</div></aside></div>
    ${familyPanel(state)}
  </div>`;
}
