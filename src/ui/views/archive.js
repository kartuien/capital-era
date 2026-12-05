/**
 * 档案：本地存档、导入导出、世界规则回顾与离开当前世界。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../../data/countries.js';
import {
  ALL_OPTIONAL_RULES,
  CORE_RULES,
  DIFFICULTIES,
  GAME_PRESETS,
  START_SIZES,
  WORLD_GENERATION_MODES,
  ruleEnabled,
} from '../../data/settings.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { formatGameDate } from '../../core/date.js';
import { listSaves } from '../../sim/save.js';
import { enabledRulesSummary, playerSnapshot, projectsView } from '../../sim/selectors.js';
import { achievementSummary } from '../../sim/achievements.js';
import { emptyState, icon, pill, progress, sectionHeading } from '../components.js';

function renderSaveRow(save) {
  return `<div class="save-row">
    <span class="save-row__icon">${icon(save.isAutosave ? 'refresh' : 'save', { size: 17 })}</span>
    <div class="save-row__identity">
      <strong>${escapeHtml(save.label)}</strong>
      <small>${escapeHtml(save.groupName ?? '')} · ${escapeHtml(String(save.year ?? ''))}年${escapeHtml(String(save.month ?? ''))}月</small>
    </div>
    <div class="save-row__meta">
      <span>${formatSavedAt(save.savedAt)}</span>
      <small>${save.isAutosave ? '自动存档' : '本地存档'}</small>
    </div>
    <div class="save-row__actions">
      <button class="button button--small button--outline" data-action="load-save" data-save-id="${escapeHtml(save.id)}">读取</button>
      <button class="icon-button" data-action="delete-save" data-save-id="${escapeHtml(save.id)}" aria-label="删除存档">${icon('trash', { size: 15 })}</button>
    </div>
  </div>`;
}

function formatSavedAt(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return iso;
  }
}

function renderWorldRules(state) {
  const config = state.config;
  const groups = [
    ['核心机制', CORE_RULES.length, CORE_RULES.map((rule) => rule.name)],
    ['扩展机制', Object.values(config.rules.extended).filter(Boolean).length, ALL_OPTIONAL_RULES.filter((rule) => config.rules.extended[rule.id]).map((rule) => rule.name)],
    ['高级机制', Object.values(config.rules.advanced).filter(Boolean).length, ALL_OPTIONAL_RULES.filter((rule) => config.rules.advanced[rule.id]).map((rule) => rule.name)],
  ];
  return `<section class="panel archive-rules">
    <div class="panel-head"><div><span class="eyebrow">WORLD CONSTITUTION</span><h2>本局世界规则</h2></div><span class="panel-head__meta">${enabledRulesSummary(state).core + enabledRulesSummary(state).extended + enabledRulesSummary(state).advanced} 项启用</span></div>
    <div class="archive-rule-grid">
      ${groups.map(([label, count, names]) => `<div class="archive-rule-group">
        <div><strong>${label}</strong><span>${count} 项</span></div>
        <p>${names.map(escapeHtml).join(' · ') || '无'}</p>
      </div>`).join('')}
    </div>
    <div class="archive-config-strip">
      <span>种子 <strong>${escapeHtml(config.basic.seed)}</strong></span>
      <span>生成 <strong>${escapeHtml(WORLD_GENERATION_MODES.find((mode) => mode.id === config.basic.generationMode)?.name ?? '')}</strong></span>
      <span>难度 <strong>${escapeHtml(DIFFICULTIES.find((item) => item.id === config.basic.difficulty)?.name ?? '')}</strong></span>
      <span>起始 <strong>${config.basic.startYear} 年</strong></span>
      <span>时长 <strong>${config.basic.durationYears} 年</strong></span>
    </div>
  </section>`;
}

export function renderArchive(state) {
  const player = playerSnapshot(state);
  const saves = listSaves();
  const projects = projectsView(state);
  const achievements = achievementSummary(state);
  return `<div class="view view--archive">
    <header class="page-head">
      <div>
        <span class="eyebrow">SETTINGS & ARCHIVE · LOCAL SAVE</span>
        <h1>游戏设置</h1>
        <p>保存时间线、调整世界规则回顾、导出档案，或结束当前时代开始新的世界。</p>
      </div>
      <div class="page-head__actions">
        <button class="button button--ghost button--small" data-action="new-world">${icon('refresh', { size: 14 })} 新世界</button>
        <button class="button button--primary button--small" data-action="save-current">${icon('save', { size: 14 })} 保存当前进度</button>
      </div>
    </header>
    <div class="archive-layout">
      <div class="archive-main">
        <section class="panel archive-saves">
          <div class="panel-head">
            <div><span class="eyebrow">SAVE ROOM</span><h2>本地存档</h2></div>
            <button class="button button--small button--outline" data-action="save-current">新建存档</button>
          </div>
          <div class="save-list">
            ${saves.length ? saves.map(renderSaveRow).join('') : emptyState('还没有存档', '保存当前进度，或导入一份 JSON 时代档案。', 'archive')}
          </div>
          <div class="archive-io">
            <button class="button button--small button--outline" data-action="export-save">${icon('download', { size: 14 })} 导出当前存档</button>
            <button class="button button--small button--ghost" data-action="import-save">${icon('upload', { size: 14 })} 导入存档文件</button>
            <input type="file" id="save-file-input" accept=".json,application/json" hidden />
          </div>
        </section>
        ${renderWorldRules(state)}
        <section class="panel achievements-panel">
          <div class="panel-head">
            <div><span class="eyebrow">LEGACY RECORDS</span><h2>时代成就</h2></div>
            <span class="panel-head__meta">${achievements.unlockedCount} / ${achievements.total} 已解锁</span>
          </div>
          ${progress(achievements.completion, { tone: 'gold', className: 'achievement-overall' })}
          <div class="achievement-grid">
            ${achievements.items.map((item) => `<div class="achievement ${item.unlocked ? 'is-unlocked' : ''}">
              <span class="achievement__icon">${icon(item.icon ?? 'sparkle', { size: 16 })}</span>
              <div><strong>${escapeHtml(item.name)}</strong><p>${escapeHtml(item.description)}</p></div>
              <span class="achievement__state">${item.unlocked ? `已解锁 · ${item.unlockedAt?.unlockedYear ?? ''}` : '未解锁'}</span>
            </div>`).join('')}
          </div>
        </section>
        <section class="panel archive-journal">
          <div class="panel-head"><div><span class="eyebrow">TIME CAPSULE</span><h2>时间线摘要</h2></div></div>
          <div class="journal-stats">
            <div><span>游戏制度</span><strong>${escapeHtml(state.config.basic.gameName)}</strong></div>
            <div><span>已推进</span><strong>${Math.floor(state.clock.tick / 360)} 年</strong></div>
            <div><span>集团净值</span><strong>${formatMoney(player.netWorth)}</strong></div>
            <div><span>未完成项目</span><strong>${projects.length}</strong></div>
          </div>
          <p>读档会恢复当前时间、全部企业、集团、AI 记忆、随机数状态与规则开关。相同种子与配置可以从头复现初始世界。</p>
        </section>
      </div>
      <aside class="archive-side">
        <section class="panel archive-danger">
          <span class="eyebrow">WORLD CONTROLS</span>
          <h2>离开这个世界</h2>
          <p>返回新世界设置中心。当前进度不会自动保存，请先保存。</p>
          <button class="button button--small button--outline" data-action="return-to-menu">${icon('arrowLeft', { size: 14 })} 返回主菜单</button>
          <button class="button button--small button--danger-ghost" data-action="new-world">${icon('refresh', { size: 14 })} 创建新世界</button>
        </section>
        <section class="panel archive-about">
          <span class="eyebrow">ABOUT</span>
          <h2>《资本时代》</h2>
          <p>第一阶段原型 · v0.1</p>
          <div class="about-lines">
            <span>7 个国家</span><span>22 个区域</span><span>10 个产业</span><span>22 家集团</span><span>50+ 家企业</span>
          </div>
          <p class="muted">数据驱动、种子可复现、模拟与界面分离。后续阶段将扩展贸易流、金融工具与更多治理系统。</p>
        </section>
      </aside>
    </div>
  </div>`;
}
