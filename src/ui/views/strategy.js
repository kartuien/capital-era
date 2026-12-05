/**
 * 自动化中心视图。
 * 展示层级权限、政策、条件规则、建议收件箱与执行日志。
 */
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { automationOverview } from '../../sim/automation.js';
import { managementOverview } from '../../sim/management.js';
import { emptyState, icon, pill, progress, statCard } from '../components.js';

const APPROVAL_LABELS = {
  auto: '规则内自动',
  suggest: '生成建议',
  board: '董事会审批',
  player: '玩家批准',
};

const SCOPE_LABELS = {
  company: '独立公司',
  subgroup: '子集团',
  region: '区域总部',
  group: '集团总部',
};

function levelBadge(level) {
  const tone = level >= 3 ? 'gold' : level >= 2 ? 'positive' : level >= 1 ? 'neutral' : 'muted';
  return pill(`L${level}`, tone, { dot: level > 0 });
}

function ruleCard(rule, overview) {
  const metric = overview.metrics.find((item) => item.id === rule.trigger?.metric)?.name ?? rule.trigger?.metric ?? '指标';
  const action = overview.actions.find((item) => item.id === rule.action)?.name ?? rule.action;
  return `<article class="auto-rule ${rule.enabled ? '' : 'is-disabled'}">
    <div class="auto-rule__main">
      <div class="auto-rule__title"><span class="auto-rule__dot"></span><strong>${escapeHtml(rule.name)}</strong>${pill(rule.enabled ? '启用' : '暂停', rule.enabled ? 'positive' : 'muted')}</div>
      <p>${escapeHtml(metric)} ${rule.trigger?.operator === 'lte' ? '≤' : rule.trigger?.operator === 'lt' ? '<' : rule.trigger?.operator === 'gt' ? '>' : '≥'} ${formatNumber(rule.trigger?.threshold ?? 0, 2)} · 持续 ${rule.durationMonths ?? 1} 个月 · 每 ${rule.frequencyMonths ?? 1} 个月</p>
      <div class="auto-rule__meta"><span>${icon('bolt', { size: 12 })} ${escapeHtml(action)}</span><span>预算 ${formatMoney(rule.budget ?? 0)}</span><span>上限 ${formatMoney(rule.maxSpend ?? 0)}</span><span>${escapeHtml(APPROVAL_LABELS[rule.approval] ?? rule.approval)}</span></div>
    </div>
    <div class="auto-rule__actions">
      <button class="icon-button" data-action="toggle-auto-rule" data-rule-id="${escapeHtml(rule.id)}" title="${rule.enabled ? '暂停规则' : '启用规则'}">${icon(rule.enabled ? 'pause' : 'play', { size: 14 })}</button>
      <button class="icon-button" data-action="delete-auto-rule" data-rule-id="${escapeHtml(rule.id)}" title="删除规则">${icon('trash', { size: 14 })}</button>
    </div>
  </article>`;
}

function allRules(state, overview) {
  const rows = [];
  for (const rule of overview.group.rules ?? []) rows.push({ rule, scope: '集团总部', company: null });
  for (const region of Object.values(overview.regional ?? {})) {
    for (const rule of region.rules ?? []) rows.push({ rule, scope: `区域 · ${state.world.regions[region.regionId]?.name ?? region.regionId}`, company: null });
  }
  for (const subgroup of overview.subgroups ?? []) {
    for (const rule of subgroup.rules ?? []) rows.push({ rule, scope: `子集团 · ${subgroup.name}`, company: null });
  }
  for (const item of overview.companies ?? []) {
    for (const rule of item.setting?.rules ?? []) rows.push({ rule, scope: `公司 · ${item.company.name}`, company: item.company });
  }
  return rows;
}

export function renderStrategy(state) {
  const overview = automationOverview(state);
  const management = managementOverview(state);
  if (!overview) return emptyState('自动化尚未初始化', '读取存档或进入游戏后会自动建立策略中心。', 'sliders');
  const companies = overview.companies;
  const countByLevel = [0, 0, 0, 0];
  for (const item of companies) countByLevel[item.effectiveLevel] = (countByLevel[item.effectiveLevel] ?? 0) + 1;
  const pending = overview.pendingRecommendations;
  const policy = overview.group.policy;
  const priorityIndustries = (policy.priorityIndustries ?? []).map((id) => INDUSTRY_BY_ID[id]?.shortName ?? id).join('、') || '未限制';
  const priorityCountries = (policy.priorityCountries ?? []).map((id) => COUNTRY_BY_ID[id]?.shortName ?? id).join('、') || '未限制';
  const regionsInUse = [...new Set(companies.map((item) => item.company.regionId))];
  const rules = allRules(state, overview);
  const group = state.world.groups[state.player.groupId];
  const monthKey = `${state.clock.year}-${String(state.clock.month).padStart(2, '0')}`;
  const monthSpend = overview.spentByMonth?.[monthKey] ?? 0;
  const cashFloor = (group?.assets ?? 0) * policy.minCashRatio;
  const automationRisks = [
    monthSpend > policy.maxMonthlyAutomationSpend * 1.1
      ? { tone: 'negative', title: '本月自动化支出超过政策上限', text: `已支出 ${formatMoney(monthSpend)}，上限 ${formatMoney(policy.maxMonthlyAutomationSpend)}。检查规则预算与执行日志。` }
      : null,
    group && group.cash < cashFloor
      ? { tone: 'warning', title: '现金低于自动化安全线', text: `现金 ${formatMoney(group.cash)}，安全线 ${formatMoney(cashFloor)}。建议暂停 L3 或下调月度支出。` }
      : null,
    overview.conflicts.length
      ? { tone: 'warning', title: `${overview.conflicts.length} 条跨层规则冲突`, text: '规则优先级为 公司 > 子集团 > 区域 > 集团；冲突会在下方冲突日志中列出。' }
      : null,
  ].filter(Boolean);
  return `<div class="view view--strategy">
    <div class="page-head strategy-head">
      <div><span class="eyebrow">AUTOMATION CENTER · GOVERNANCE</span><h1>自动化中心</h1><p>将集团的意志写成规则，把授权、预算与审批留在自己手中。</p></div>
      <div class="page-head__actions"><button class="button button--ghost" data-action="open-auto-policy">${icon('sliders', { size: 15 })} 集团政策</button><button class="button button--primary" data-action="open-auto-rule" data-scope="group">${icon('plus', { size: 15 })} 新建规则</button></div>
    </div>
    <div class="strategy-status">
      <section class="panel strategy-level-panel">
        <div class="panel-head"><div><span class="eyebrow">HEADQUARTERS AUTHORITY</span><h2>集团总部授权</h2></div><button class="text-button" data-action="open-auto-level" data-scope="group">调整等级 →</button></div>
        <div class="strategy-level-track">${overview.levels.map((level) => `<div class="strategy-level ${overview.group.level === level.level ? 'is-active' : ''}" data-action="open-auto-level" data-scope="group" data-level="${level.level}" role="button" tabindex="0"><span class="strategy-level__num">L${level.level}</span><strong>${escapeHtml(level.name.replace(`L${level.level} `, ''))}</strong><p>${escapeHtml(level.description)}</p>${overview.group.level === level.level ? pill('当前', 'gold') : ''}</div>`).join('')}</div>
      </section>
      <section class="panel strategy-inbox-panel">
        <div class="panel-head"><div><span class="eyebrow">APPROVAL INBOX</span><h2>待处理建议</h2></div>${pill(`${pending.length} 项`, pending.length ? 'gold' : 'muted')}</div>
        ${pending.length ? `<div class="strategy-inbox">${pending.map((item) => `<article class="strategy-inbox__item"><div><span class="eyebrow">${escapeHtml(item.ruleName)}</span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.summary)}</p><small>${escapeHtml(SCOPE_LABELS[item.scope] ?? item.scope)} · 预算 ${formatMoney(item.amount)}</small></div><div class="strategy-inbox__actions"><button class="button button--small button--primary" data-action="approve-auto-rec" data-rec-id="${escapeHtml(item.id)}">批准</button><button class="button button--small button--ghost" data-action="reject-auto-rec" data-rec-id="${escapeHtml(item.id)}">驳回</button></div></article>`).join('')}</div>` : emptyState('没有待审批事项', 'AI 正在规则、预算和授权范围内工作。需要你决定的事项会出现在这里。', 'inbox')}
      </section>
    </div>
    <div class="strategy-stats">
      ${statCard({ label: '自动化覆盖', value: `${countByLevel[2] + countByLevel[3]} / ${companies.length}`, meta: '家公司处于 L2–L3', iconName: 'nodes' })}
      ${statCard({ label: '本月自动化支出', value: formatMoney(overview.spentByMonth?.[`${state.clock.year}-${String(state.clock.month).padStart(2, '0')}`] ?? 0), meta: `上限 ${formatMoney(policy.maxMonthlyAutomationSpend)}`, iconName: 'vault' })}
      ${statCard({ label: '管理负荷', value: management ? `${formatPercent(management.utilization, 0)}` : '—', meta: management ? `容量 ${formatNumber(management.capacity, 1)} / 跨度 ${formatNumber(management.span, 1)}` : '', iconName: 'gear' })}
      ${statCard({ label: '执行记录', value: `${overview.executionLog.length}`, meta: '条近期自动化操作', iconName: 'ledger' })}
    </div>
    <div class="automation-risk-strip ${automationRisks.length ? 'has-risk' : ''}">
      <div class="automation-risk-strip__head"><span>${icon(automationRisks.length ? 'alert' : 'shield', { size: 15 })}</span><strong>${automationRisks.length ? '自动化风控预警' : '自动化风控正常'}</strong><small>${automationRisks.length ? '先看这里，再继续放权' : '支出、现金与规则权限均在政策内'}</small></div>
      ${automationRisks.length ? `<div class="automation-risk-list">${automationRisks.map((risk) => `<div class="automation-risk automation-risk--${risk.tone}"><strong>${escapeHtml(risk.title)}</strong><p>${escapeHtml(risk.text)}</p></div>`).join('')}</div>` : ''}
    </div>
    <div class="strategy-main-grid">
      <section class="panel strategy-policy-panel">
        <div class="panel-head"><div><span class="eyebrow">GROUP MANDATE</span><h2>集团级政策</h2></div><button class="text-button" data-action="open-auto-policy">编辑 →</button></div>
        <div class="policy-grid"><div><span>最低现金 / 总资产</span><strong>${(policy.minCashRatio * 100).toFixed(0)}%</strong></div><div><span>最高负债 / 净值</span><strong>${(policy.maxDebtRatio * 100).toFixed(0)}%</strong></div><div><span>研发预算 / 营收</span><strong>${(policy.rndRatio * 100).toFixed(0)}%</strong></div><div><span>大型收购门槛</span><strong>${formatMoney(policy.largeAcquisitionThreshold)}</strong></div><div><span>月度自动化上限</span><strong>${formatMoney(policy.maxMonthlyAutomationSpend)}</strong></div><div><span>风险上限</span><strong>${(policy.riskLimit * 100).toFixed(0)}%</strong></div></div>
        <div class="policy-priorities"><span>产业优先：<strong>${escapeHtml(priorityIndustries)}</strong></span><span>国家优先：<strong>${escapeHtml(priorityCountries)}</strong></span></div>
        <div class="policy-toggles">${pill(policy.allowNewCompanies ? '允许新建企业' : '禁止新建企业', policy.allowNewCompanies ? 'positive' : 'muted')}${pill(policy.allowAcquisitions ? '允许收购' : '禁止收购', policy.allowAcquisitions ? 'positive' : 'muted')}${pill(policy.allowOverseasExpansion ? '允许海外扩张' : '限制海外', policy.allowOverseasExpansion ? 'positive' : 'muted')}${pill(policy.allowDividends ? '允许提高分红' : '冻结分红', policy.allowDividends ? 'positive' : 'muted')}</div>
      </section>
      <section class="panel strategy-scope-panel">
        <div class="panel-head"><div><span class="eyebrow">MULTI-LEVEL CONTROL</span><h2>分层权限</h2></div><button class="text-button" data-action="open-auto-subgroup">${icon('plus', { size: 13 })} 子集团</button></div>
        <div class="scope-summary"><div class="scope-summary__row"><span class="scope-summary__label">集团总部</span><div class="scope-summary__levels">${levelBadge(overview.group.level)}<span>${escapeHtml(overview.group.levelInfo?.name ?? '')}</span></div><button class="text-button" data-action="open-auto-level" data-scope="group">设置</button></div>${regionsInUse.map((regionId) => { const region = state.world.regions[regionId]; const level = overview.regional[regionId]?.level; return `<div class="scope-summary__row"><span class="scope-summary__label">${escapeHtml(region?.name ?? regionId)}</span><div class="scope-summary__levels">${level == null ? pill('继承集团', 'muted') : levelBadge(level)}</div><button class="text-button" data-action="open-auto-level" data-scope="region" data-scope-id="${escapeHtml(regionId)}">设置</button></div>`; }).join('')}</div>
        <div class="company-auto-list">${companies.map(({ company, effectiveLevel, setting }) => `<div class="company-auto-row"><div><strong>${escapeHtml(company.name)}</strong><span>${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.shortName ?? '')} · ${escapeHtml(setting.templateId ?? 'steady')}</span></div><div>${setting.levelOverride == null ? pill('继承', 'muted') : levelBadge(setting.levelOverride)} ${levelBadge(effectiveLevel)}</div><button class="text-button" data-action="open-company-auto" data-company-id="${escapeHtml(company.id)}">配置</button></div>`).join('')}</div>
        ${overview.subgroups.length ? `<div class="subgroup-list">${overview.subgroups.map((subgroup) => `<div class="subgroup-row"><span>${escapeHtml(subgroup.name)}</span>${levelBadge(subgroup.level)}<small>${subgroup.companyIds.length} 家公司</small><button class="text-button" data-action="open-auto-level" data-scope="subgroup" data-scope-id="${escapeHtml(subgroup.id)}">设置</button></div>`).join('')}</div>` : `<p class="panel-note">尚未建立子集团。把同产业或同区域的公司编成子集团，可以在集团与公司之间增加一层授权。</p>`}
      </section>
    </div>
    <section class="panel strategy-rules-panel">
      <div class="panel-head"><div><span class="eyebrow">ALL RULES · ${rules.length}</span><h2>全部自动化规则</h2></div><div class="rule-toolbar"><button class="button button--small button--ghost" data-action="bulk-auto-template">${icon('template', { size: 13 })} 批量应用模板</button><button class="button button--small button--ghost" data-action="open-auto-rule" data-scope="group">${icon('plus', { size: 14 })} 新建规则</button></div></div>
      <div class="auto-rules">${rules.length ? rules.map(({ rule, scope }) => `<div class="auto-rule-wrap"><span class="auto-rule-scope">${escapeHtml(scope)}</span>${ruleCard(rule, overview)}</div>`).join('') : emptyState('没有条件规则', '规则让集团在特定条件下自动评估投资、重组、招聘或扩张。', 'sliders', `<button class="button button--primary" data-action="open-auto-rule" data-scope="group">创建第一条规则</button>`)}</div>
    </section>
    <div class="strategy-bottom-grid">
      <section class="panel"><div class="panel-head"><div><span class="eyebrow">EXECUTION LOG</span><h2>执行记录</h2></div></div>${overview.executionLog.length ? `<div class="auto-log">${overview.executionLog.slice(0, 12).map((entry) => `<div class="auto-log__row auto-log__row--${escapeHtml(entry.status)}"><span class="auto-log__time">${entry.year}.${String(entry.month).padStart(2, '0')}</span><div><strong>${escapeHtml(entry.ruleName ?? '自动化')}</strong><p>${escapeHtml(entry.message ?? '')}</p></div>${pill(entry.status === 'executed' ? '已执行' : entry.status === 'recommended' ? '待批' : entry.status === 'blocked' ? '被阻止' : entry.status === 'failed' ? '失败' : '记录', entry.status === 'executed' ? 'positive' : entry.status === 'blocked' || entry.status === 'failed' ? 'negative' : 'neutral')}</div>`).join('')}</div>` : emptyState('尚无自动化操作', '当规则触发或你批准建议后，执行记录会在这里出现。', 'ledger')}</section>
      <section class="panel"><div class="panel-head"><div><span class="eyebrow">CONFLICT LOG</span><h2>冲突与覆盖</h2></div></div>${overview.conflicts.length ? `<div class="conflict-log">${overview.conflicts.map((item) => `<div><strong>${escapeHtml(item.companyName ?? '')}</strong><p>${escapeHtml(item.text ?? '')}</p><small>${item.year ?? ''}.${String(item.month ?? '').padStart(2, '0')}</small></div>`).join('')}</div>` : emptyState('没有权限冲突', '当公司、子集团、区域或集团政策互相覆盖时，系统会在这里报告。', 'shield')}<div class="strategy-footer-note">${icon('info', { size: 14 })} 自动化只使用集团现金与授信；所有支出仍受政策、规则预算与审批约束。</div></section>
    </div>
  </div>`;
}
