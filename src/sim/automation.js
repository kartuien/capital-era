/**
 * 集团自动化策略中心。
 * ------------------------------------------------------------------
 * 这不是一个全局自动按钮，而是一套分层经营系统：
 * - 权限层级：L0 手动、L1 建议、L2 半自动、L3 全自动；
 * - 作用域：集团总部、区域总部、子集团、独立公司；
 * - 集团政策：现金、负债、研发、产业/国家偏好、审批与预算；
 * - 条件规则：触发指标、持续时间、频率、动作、预算、审批和资金上限；
 * - 执行收件箱：建议和需要审批的操作集中展示，玩家可批准/驳回。
 *
 * 冲突优先级：公司 > 子集团 > 区域 > 集团。发生覆盖时写入冲突记录。
 */
import {
  AUTOMATION_LEVELS,
  COMPANY_AUTOMATION_TEMPLATES,
  DEFAULT_GROUP_POLICY,
  DEFAULT_GROUP_RULES,
  PRICING_OPTIONS,
  RULE_APPROVALS,
  RULE_OPERATORS,
  SCOPE_PRECEDENCE,
  cloneDefaultGroupPolicy,
  cloneDefaultPreferences,
  cloneDefaultRules,
} from '../data/automation.js';
import { INDUSTRY_BY_ID, INDUSTRIES } from '../data/industries.js';
import { COUNTRY_BY_ID } from '../data/countries.js';
import { AUTOMATION_ACTIONS, AUTOMATION_METRICS } from '../data/economy.js';
import { getRegionsOfCountry } from '../data/regions.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import {
  actionAcquireCompany,
  actionBuildCompany,
  actionExpandMarket,
  listAcquisitionTargets,
} from './actions.js';
import { requestBoardApproval } from './board.js';
import { companyFairValue } from './equity.js';
import { estimateNewCompanyBaseCost } from './projects.js';
import { hireEmployees, trainEmployees } from './labor.js';
import { repayDebt, issueLoan, borrowingCapacity } from './banking.js';
import { managerDecisionNoise } from './managers.js';

const MAJOR_ACTIONS = new Set([
  'investNewCompany',
  'acquireCompany',
  'increaseDividend',
  'reduceDebt',
  'marketExpansion',
]);
const ROUTINE_ACTIONS = new Set(['companyRnd', 'hireStaff', 'trainStaff', 'adjustPrice', 'pauseInvestment']);
const MAX_ACTIONS_PER_MONTH = 8;
const MAX_LOG = 90;
const MAX_INBOX = 30;

function monthKey(state) {
  return `${state.clock.year}-${String(state.clock.month).padStart(2, '0')}`;
}

function ensureCompanySettings(state, company) {
  if (!company) return null;
  const automation = state.player?.automation;
  if (!automation) return null;
  automation.companies = automation.companies ?? {};
  const current = automation.companies[company.id];
  automation.companies[company.id] = {
    levelOverride: current?.levelOverride ?? null,
    useGroupRules: current?.useGroupRules ?? true,
    templateId: current?.templateId ?? 'steady',
    preferences: { ...cloneDefaultPreferences(), ...(current?.preferences ?? company.automationPreferences ?? {}) },
    rules: Array.isArray(current?.rules) ? current.rules : [],
    lastRunTick: current?.lastRunTick ?? 0,
  };
  company.automationPreferences = automation.companies[company.id].preferences;
  return automation.companies[company.id];
}

export function ensureAutomationState(state) {
  if (!state.player) return null;
  const automation = state.player.automation;
  if (!automation) return initializeAutomation(state.player);
  automation.group = automation.group ?? {};
  automation.group.level = clamp(Number(automation.group.level ?? 0), 0, 3);
  automation.group.policy = { ...cloneDefaultGroupPolicy(), ...(automation.group.policy ?? {}) };
  automation.group.rules = Array.isArray(automation.group.rules)
    ? automation.group.rules
    : cloneDefaultRules();
  automation.regional = automation.regional ?? {};
  automation.subgroups = Array.isArray(automation.subgroups) ? automation.subgroups : [];
  automation.companies = automation.companies ?? {};
  automation.customTemplates = Array.isArray(automation.customTemplates) ? automation.customTemplates : [];
  automation.inbox = Array.isArray(automation.inbox) ? automation.inbox : [];
  automation.executionLog = Array.isArray(automation.executionLog) ? automation.executionLog : [];
  automation.conflicts = Array.isArray(automation.conflicts) ? automation.conflicts : [];
  automation.ruleStates = automation.ruleStates && typeof automation.ruleStates === 'object' ? automation.ruleStates : {};
  automation.spentByMonth = automation.spentByMonth && typeof automation.spentByMonth === 'object' ? automation.spentByMonth : {};
  automation.ruleSeq = automation.ruleSeq ?? automation.group.rules.length + 20;
  automation.lastRunTick = automation.lastRunTick ?? 0;
  automation.pausedUntilTick = automation.pausedUntilTick ?? 0;
  if (!Array.isArray(automation.templates) || !automation.templates.length) {
    automation.templates = COMPANY_AUTOMATION_TEMPLATES.map((template) => structuredClone(template));
  }
  const group = state.world.groups[state.player.groupId];
  for (const companyId of group?.companyIds ?? []) {
    const company = state.world.companies[companyId];
    if (company?.status === 'active') ensureCompanySettings(state, company);
  }
  for (const [regionId, entry] of Object.entries(automation.regional)) {
    entry.level = entry.level == null ? null : clamp(Number(entry.level), 0, 3);
    entry.rules = Array.isArray(entry.rules) ? entry.rules : [];
  }
  return automation;
}

function initializeAutomation(player) {
  player.automation = {
    version: 2,
    group: { level: 0, policy: cloneDefaultGroupPolicy(), rules: cloneDefaultRules() },
    regional: {},
    subgroups: [],
    companies: {},
    templates: COMPANY_AUTOMATION_TEMPLATES.map((template) => structuredClone(template)),
    customTemplates: [],
    inbox: [],
    executionLog: [],
    conflicts: [],
    ruleStates: {},
    spentByMonth: {},
    ruleSeq: 20,
    lastRunTick: 0,
    pausedUntilTick: 0,
  };
  return player.automation;
}

function effectiveScopeForCompany(state, company) {
  const automation = ensureAutomationState(state);
  if (!automation || !company) return { level: 0, sources: [] };
  const companySetting = automation.companies[company.id];
  if (companySetting?.levelOverride != null) {
    return {
      level: companySetting.levelOverride,
      source: 'company',
      levelOverride: companySetting.levelOverride,
    };
  }
  const subgroup = automation.subgroups.find((item) => item.companyIds?.includes(company.id));
  if (subgroup?.level != null) {
    return { level: subgroup.level, source: 'subgroup', subgroup };
  }
  const region = automation.regional[company.regionId];
  if (region?.level != null) {
    return { level: region.level, source: 'region', region };
  }
  return { level: automation.group.level ?? 0, source: 'group' };
}

export function effectiveAutomationLevel(state, companyId) {
  const company = state.world.companies[companyId];
  return effectiveScopeForCompany(state, company).level;
}

export function setAutomationLevel(state, { scope, scopeId = null, level }) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const numeric = clamp(Math.round(Number(level)), 0, 3);
  if (!AUTOMATION_LEVELS.some((item) => item.level === numeric)) {
    return { ok: false, message: '自动化等级必须为 0–3。' };
  }
  if (scope === 'group') {
    automation.group.level = numeric;
    return { ok: true, message: `集团总部权限已设为 L${numeric}。` };
  }
  if (scope === 'company') {
    const company = state.world.companies[scopeId];
    if (!company || company.controllingGroupId !== state.player.groupId) {
      return { ok: false, message: '只能设置自己控制的企业。' };
    }
    ensureCompanySettings(state, company);
    automation.companies[scopeId].levelOverride = numeric;
    return { ok: true, message: `${company.name}权限已设为 L${numeric}。` };
  }
  if (scope === 'region') {
    const region = state.world.regions[scopeId];
    if (!region) return { ok: false, message: '区域无效。' };
    automation.regional[scopeId] = automation.regional[scopeId] ?? { level: null, rules: [] };
    automation.regional[scopeId].level = numeric;
    return { ok: true, message: `${region.name}区域总部权限已设为 L${numeric}。` };
  }
  if (scope === 'subgroup') {
    const subgroup = automation.subgroups.find((item) => item.id === scopeId);
    if (!subgroup) return { ok: false, message: '子集团不存在。' };
    subgroup.level = numeric;
    return { ok: true, message: `${subgroup.name}权限已设为 L${numeric}。` };
  }
  return { ok: false, message: '未知自动化层级。' };
}

export function setGroupAutomationPolicy(state, patch = {}) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const policy = automation.group.policy;
  const numericFields = [
    'minCashRatio',
    'maxDebtRatio',
    'rndRatio',
    'riskLimit',
    'largeAcquisitionThreshold',
    'requireApprovalAbove',
    'maxMonthlyAutomationSpend',
    'dividendFloor',
  ];
  for (const field of numericFields) {
    if (patch[field] === undefined) continue;
    const numeric = Number(patch[field]);
    if (!Number.isFinite(numeric)) return { ok: false, message: `${field} 必须是数字。` };
    policy[field] = roundTo(numeric, 4);
  }
  if (Array.isArray(patch.priorityIndustries)) {
    policy.priorityIndustries = patch.priorityIndustries.filter((id) => INDUSTRY_BY_ID[id]).slice(0, 4);
  }
  if (Array.isArray(patch.priorityCountries)) {
    policy.priorityCountries = patch.priorityCountries.filter((id) => COUNTRY_BY_ID[id]).slice(0, 4);
  }
  for (const bool of ['allowOverseasExpansion', 'allowAcquisitions', 'allowNewCompanies', 'allowDividends']) {
    if (patch[bool] !== undefined) policy[bool] = Boolean(patch[bool]);
  }
  policy.minCashRatio = clamp(policy.minCashRatio, 0, 0.8);
  policy.maxDebtRatio = clamp(policy.maxDebtRatio, 0.1, 1.2);
  policy.rndRatio = clamp(policy.rndRatio, 0, 0.25);
  policy.riskLimit = clamp(policy.riskLimit, 0.05, 1);
  policy.largeAcquisitionThreshold = clamp(policy.largeAcquisitionThreshold, 1, 500);
  policy.requireApprovalAbove = clamp(policy.requireApprovalAbove, 1, 500);
  policy.maxMonthlyAutomationSpend = clamp(policy.maxMonthlyAutomationSpend, 0, 500);
  return { ok: true, message: '集团自动化政策已更新。' };
}

export function applyCompanyTemplate(state, companyId, templateId, { saveAs = null } = {}) {
  const automation = ensureAutomationState(state);
  const company = state.world.companies[companyId];
  if (!automation || !company || company.controllingGroupId !== state.player?.groupId) {
    return { ok: false, message: '只能配置自己控制的企业。' };
  }
  const template =
    automation.templates.find((item) => item.id === templateId) ??
    automation.customTemplates.find((item) => item.id === templateId);
  if (!template) return { ok: false, message: '模板不存在。' };
  ensureCompanySettings(state, company);
  automation.companies[companyId].templateId = template.id;
  automation.companies[companyId].preferences = { ...cloneDefaultPreferences(), ...template.preferences };
  company.automationPreferences = automation.companies[companyId].preferences;
  if (saveAs) {
    automation.customTemplates.push({
      id: `custom-${automation.customTemplates.length + 1}`,
      name: saveAs,
      description: '玩家自定义模板',
      preferences: { ...company.automationPreferences },
    });
  }
  return { ok: true, message: `已应用「${template.name}」模板。` };
}

export function updateCompanyAutomationPreferences(state, companyId, preferences = {}) {
  const automation = ensureAutomationState(state);
  const company = state.world.companies[companyId];
  if (!automation || !company || company.controllingGroupId !== state.player?.groupId) {
    return { ok: false, message: '只能配置自己控制的企业。' };
  }
  ensureCompanySettings(state, company);
  const current = automation.companies[companyId];
  const next = { ...current.preferences, ...preferences };
  for (const key of [
    'inventoryMonths',
    'marketingRate',
    'trainingBudgetRate',
    'rndBudgetRate',
    'targetMargin',
    'maxHiringRatio',
  ]) {
    if (next[key] !== undefined) next[key] = roundTo(Number(next[key]) || 0, 4);
  }
  current.preferences = next;
  current.templateId = 'custom';
  company.automationPreferences = next;
  return { ok: true, preferences: next, message: `${company.name}的经营偏好已更新。` };
}

export function saveCustomTemplate(state, companyId, name) {
  const automation = ensureAutomationState(state);
  const company = state.world.companies[companyId];
  if (!automation || !company || company.controllingGroupId !== state.player?.groupId) {
    return { ok: false, message: '只能保存自己企业的配置。' };
  }
  ensureCompanySettings(state, company);
  const template = {
    id: `custom-${automation.customTemplates.length + 1}`,
    name: name?.trim() || `自定义模板 ${automation.customTemplates.length + 1}`,
    description: '玩家自定义经营模板',
    preferences: { ...automation.companies[companyId].preferences },
    createdAt: new Date().toISOString(),
  };
  automation.customTemplates.push(template);
  return { ok: true, template, message: `模板「${template.name}」已保存。` };
}

export function createAutomationSubgroup(state, { name, companyIds = [] }) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const group = state.world.groups[state.player.groupId];
  const validIds = companyIds.filter((id) => group.companyIds.includes(id));
  const subgroup = {
    id: `subgroup-${automation.subgroups.length + 1}`,
    name: name?.trim() || `子集团 ${automation.subgroups.length + 1}`,
    companyIds: validIds,
    level: 1,
    rules: [],
    createdAtTick: state.clock.tick,
  };
  automation.subgroups.push(subgroup);
  return { ok: true, subgroup, message: `子集团「${subgroup.name}」已建立。` };
}

export function assignCompanyToSubgroup(state, { subgroupId, companyId }) {
  const automation = ensureAutomationState(state);
  const subgroup = automation?.subgroups.find((item) => item.id === subgroupId);
  const group = state.world.groups[state.player.groupId];
  if (!subgroup || !group.companyIds.includes(companyId)) return { ok: false, message: '子集团或公司无效。' };
  for (const item of automation.subgroups) {
    item.companyIds = (item.companyIds ?? []).filter((id) => id !== companyId);
  }
  subgroup.companyIds.push(companyId);
  return { ok: true, message: '公司已归入子集团。' };
}

function scopeRulesFor(state, scope) {
  const automation = ensureAutomationState(state);
  if (!automation) return [];
  if (scope.type === 'group') return automation.group.rules;
  if (scope.type === 'company') return automation.companies[scope.id]?.rules ?? [];
  if (scope.type === 'region') return automation.regional[scope.id]?.rules ?? [];
  if (scope.type === 'subgroup') return automation.subgroups.find((item) => item.id === scope.id)?.rules ?? [];
  return [];
}

export function addAutomationRule(state, { scope = 'group', scopeId = null, rule = {} }) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const metric = AUTOMATION_METRICS.find((item) => item.id === rule.trigger?.metric);
  const action = AUTOMATION_ACTIONS.find((item) => item.id === rule.action);
  const operator = RULE_OPERATORS.find((item) => item.id === (rule.trigger?.operator ?? 'gte'));
  if (!metric) return { ok: false, message: '规则的触发指标无效。' };
  if (!action) return { ok: false, message: '规则的执行动作无效。' };
  if (!operator) return { ok: false, message: '比较方式无效。' };
  const approval = RULE_APPROVALS.some((item) => item.id === rule.approval) ? rule.approval : 'suggest';
  automation.ruleSeq = (automation.ruleSeq ?? 20) + 1;
  const newRule = {
    id: `rule-custom-${automation.ruleSeq}`,
    ownerScope: scope,
    ownerId: scopeId,
    name: rule.name?.trim() || `自定义规则 ${automation.ruleSeq}`,
    enabled: rule.enabled !== false,
    trigger: {
      metric: metric.id,
      operator: operator.id,
      threshold: roundTo(Number(rule.trigger?.threshold) || 0, 4),
    },
    durationMonths: Math.max(1, Math.round(Number(rule.durationMonths) || 1)),
    frequencyMonths: Math.max(1, Math.round(Number(rule.frequencyMonths) || 1)),
    action: action.id,
    budget: roundTo(Math.max(0, Number(rule.budget) || 0), 2),
    approval,
    maxSpend: roundTo(Math.max(0, Number(rule.maxSpend) || 0), 2),
    scope: metric.scope === 'company' ? 'company' : metric.scope === 'region' ? 'region' : 'group',
    createdAtTick: state.clock.tick,
  };
  if (scope === 'group') automation.group.rules.push(newRule);
  else if (scope === 'company') {
    ensureCompanySettings(state, state.world.companies[scopeId]);
    if (!automation.companies[scopeId]) return { ok: false, message: '公司无效。' };
    automation.companies[scopeId].rules.push(newRule);
  } else if (scope === 'region') {
    automation.regional[scopeId] = automation.regional[scopeId] ?? { level: null, rules: [] };
    automation.regional[scopeId].rules.push(newRule);
  } else if (scope === 'subgroup') {
    const subgroup = automation.subgroups.find((item) => item.id === scopeId);
    if (!subgroup) return { ok: false, message: '子集团无效。' };
    subgroup.rules = subgroup.rules ?? [];
    subgroup.rules.push(newRule);
  }
  return { ok: true, rule: newRule, message: `规则「${newRule.name}」已创建。` };
}

export function updateAutomationRule(state, { ruleId, patch = {} }) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const rule = findRule(automation, ruleId);
  if (!rule) return { ok: false, message: '规则不存在。' };
  if (patch.name !== undefined) rule.name = String(patch.name).slice(0, 40);
  if (patch.enabled !== undefined) rule.enabled = Boolean(patch.enabled);
  for (const key of ['durationMonths', 'frequencyMonths']) {
    if (patch[key] !== undefined) rule[key] = Math.max(1, Math.round(Number(patch[key]) || 1));
  }
  for (const key of ['budget', 'maxSpend']) {
    if (patch[key] !== undefined) rule[key] = roundTo(Math.max(0, Number(patch[key]) || 0), 2);
  }
  if (patch.approval && RULE_APPROVALS.some((item) => item.id === patch.approval)) rule.approval = patch.approval;
  if (patch.trigger) {
    if (patch.trigger.threshold !== undefined) rule.trigger.threshold = roundTo(Number(patch.trigger.threshold) || 0, 4);
    if (patch.trigger.metric && AUTOMATION_METRICS.some((item) => item.id === patch.trigger.metric)) {
      rule.trigger.metric = patch.trigger.metric;
    }
    if (patch.trigger.operator && RULE_OPERATORS.some((item) => item.id === patch.trigger.operator)) {
      rule.trigger.operator = patch.trigger.operator;
    }
  }
  return { ok: true, rule, message: '规则已更新。' };
}

function findRule(automation, ruleId) {
  const collections = [
    automation.group.rules,
    ...Object.values(automation.companies ?? {}).map((item) => item.rules ?? []),
    ...Object.values(automation.regional ?? {}).map((item) => item.rules ?? []),
    ...(automation.subgroups ?? []).map((item) => item.rules ?? []),
  ];
  for (const rules of collections) {
    const rule = rules.find((item) => item.id === ruleId);
    if (rule) return rule;
  }
  return null;
}

export function removeAutomationRule(state, ruleId) {
  const automation = ensureAutomationState(state);
  if (!automation) return { ok: false, message: '自动化状态未初始化。' };
  const collections = [
    automation.group.rules,
    ...Object.values(automation.companies ?? {}).map((item) => item.rules ?? []),
    ...Object.values(automation.regional ?? {}).map((item) => item.rules ?? []),
    ...(automation.subgroups ?? []).map((item) => item.rules ?? []),
  ];
  for (const rules of collections) {
    const index = rules.findIndex((item) => item.id === ruleId);
    if (index >= 0) {
      rules.splice(index, 1);
      return { ok: true, message: '规则已删除。' };
    }
  }
  return { ok: false, message: '规则不存在。' };
}

function industryAverageMargin(state, industryId) {
  const companies = Object.values(state.world.companies).filter(
    (company) => company.status === 'active' && company.industryId === industryId,
  );
  if (!companies.length) return 0;
  return companies.reduce((total, company) => total + (company.monthly?.margin ?? 0), 0) / companies.length;
}

function industryDemandGrowth(state, industryId) {
  const markets = Object.values(state.world.markets).filter((market) => market.industryId === industryId);
  let current = 0;
  let previous = 0;
  for (const market of markets) {
    current += market.demand ?? 0;
    previous += market.history?.at(-2)?.demand ?? market.demand ?? 0;
  }
  return previous > 0 ? current / previous - 1 : 0;
}

function regionShareOfGroup(state, groupId, regionId) {
  return state.world.regions[regionId]?.influenceShare?.[groupId] ?? 0;
}

function maxRegionShareOfGroup(state, groupId) {
  let max = 0;
  let best = null;
  for (const region of Object.values(state.world.regions)) {
    const share = region.influenceShare?.[groupId] ?? 0;
    if (share > max) {
      max = share;
      best = region;
    }
  }
  return { share: max, region: best };
}

function bestAcquisitionRatio(state, maxSpend = Infinity) {
  const targets = Object.values(state.world.companies)
    .filter((company) => company.status === 'active' && !company.isPlayerOwned)
    .map((company) => {
      const fair = Math.max(companyFairValue(company), company.valuation ?? 0);
      const price = company.askingPrice ?? company.valuation * 1.16;
      return { company, price, ratio: price / Math.max(0.01, fair) };
    })
    .filter((item) => item.price <= maxSpend)
    .sort((a, b) => a.ratio - b.ratio);
  return targets[0] ?? null;
}

function metricValue(state, rule, context) {
  const group = state.world.groups[state.player.groupId];
  const metric = rule.trigger.metric;
  if (metric === 'cashRatio') {
    const owner = context.company ?? group;
    return owner === group ? (group.cash ?? 0) / Math.max(1, group.assets ?? 0) : (context.company.cash ?? 0) / Math.max(1, context.company.assets ?? 0);
  }
  if (metric === 'debtRatio') {
    return (group.debt ?? 0) / Math.max(1, group.valuation ?? 0);
  }
  if (metric === 'companyLossMonths') {
    return context.company?.distressMonths ?? 0;
  }
  if (metric === 'valuationDiscount') {
    if (context.company) {
      return (context.company.valuation ?? 0) / Math.max(0.01, companyFairValue(context.company));
    }
    const best = bestAcquisitionRatio(state);
    return best?.ratio ?? 1;
  }
  if (metric === 'utilization') {
    return context.company?.utilization ?? group.metrics?.utilization ?? 0;
  }
  if (metric === 'companyCashRatio') {
    return context.company ? (context.company.cash ?? 0) / Math.max(1, context.company.assets ?? 0) : 0;
  }
  if (metric === 'monthlyRevenueGrowth') {
    const history = context.company?.history ?? [];
    if (history.length < 2) return 0;
    const current = history.at(-1).revenue ?? 0;
    const previous = history.at(-2).revenue ?? 0;
    return previous > 0 ? current / previous - 1 : 0;
  }
  if (metric === 'regionShare') {
    if (context.region) return regionShareOfGroup(state, group.id, context.region.id);
    return maxRegionShareOfGroup(state, group.id).share;
  }
  if (metric === 'industryMargin') {
    const industryId = context.industryId ?? context.company?.industryId ?? rule.industryId;
    if (industryId) return industryAverageMargin(state, industryId);
    return Math.max(...INDUSTRIES.map((industry) => industryAverageMargin(state, industry.id)));
  }
  if (metric === 'industryDemandGrowth') {
    const industryId = context.industryId ?? context.company?.industryId ?? rule.industryId;
    if (industryId) return industryDemandGrowth(state, industryId);
    return Math.max(...INDUSTRIES.map((industry) => industryDemandGrowth(state, industry.id)));
  }
  return 0;
}

function compare(value, operator, threshold) {
  if (operator === 'gte') return value >= threshold;
  if (operator === 'lte') return value <= threshold;
  if (operator === 'gt') return value > threshold;
  if (operator === 'lt') return value < threshold;
  return false;
}

function triggerContexts(state, rule) {
  const automation = ensureAutomationState(state);
  const group = state.world.groups[state.player.groupId];
  const contexts = [];
  if (rule.scope === 'group') {
    contexts.push({ type: 'group', group });
  } else if (rule.scope === 'company') {
    for (const companyId of group.companyIds) {
      const company = state.world.companies[companyId];
      if (company?.status === 'active') contexts.push({ type: 'company', company, group });
    }
  } else if (rule.scope === 'region') {
    const regions = new Set(
      group.companyIds
        .map((id) => state.world.companies[id]?.regionId)
        .filter(Boolean),
    );
    for (const regionId of regions) {
      const region = state.world.regions[regionId];
      if (region) contexts.push({ type: 'region', region, group });
    }
  }
  return contexts;
}

function ruleStateFor(state, rule, context) {
  const automation = ensureAutomationState(state);
  const contextId = context.company?.id ?? context.region?.id ?? 'group';
  const key = `${rule.id}:${contextId}`;
  automation.ruleStates[key] = automation.ruleStates[key] ?? {
    activeMonths: 0,
    lastTick: -9999,
    lastExecutedTick: -99999,
  };
  return automation.ruleStates[key];
}

function chooseOpportunity(state, rule) {
  const policy = ensureAutomationState(state).group.policy;
  const preferredIndustries = policy.priorityIndustries?.length
    ? policy.priorityIndustries
    : state.world.groups[state.player.groupId].preferredIndustries ?? [];
  const candidates = [];
  for (const country of Object.values(state.world.countries)) {
    if (policy.priorityCountries?.length && !policy.priorityCountries.includes(country.id)) continue;
    if (!policy.allowOverseasExpansion && country.id !== state.world.groups[state.player.groupId].countryId) continue;
    for (const industry of INDUSTRIES) {
      const preferred = preferredIndustries.includes(industry.id);
      if (preferredIndustries.length && !preferred && candidates.length > 4) continue;
      const market = state.world.markets[`${country.id}:${industry.id}`];
      if (!market) continue;
      const gap = market.supply > 0 ? market.demand / market.supply : 1.8;
      const score =
        Math.max(0.2, gap - 0.6) *
        (preferred ? 1.55 : 1) *
        (0.65 + country.tradeOpenness * 0.3) *
        (0.8 + (market.priceIndex - 100) / 400);
      if (score <= 0) continue;
      const regions = getRegionsOfCountry(country.id)
        .map((region) => state.world.regions[region.id])
        .filter(Boolean)
        .sort(
          (a, b) =>
            (b.industryBias[industry.id] ?? 0.8) - (a.industryBias[industry.id] ?? 0.8) ||
            b.businessClimate - a.businessClimate,
        );
      if (!regions.length) continue;
      candidates.push({ country, industry, region: regions[0], gap, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ?? null;
}

function chooseMarketExpansion(state, policy) {
  const group = state.world.groups[state.player.groupId];
  const companies = group.companyIds
    .map((id) => state.world.companies[id])
    .filter((company) => company?.status === 'active' && (company.footprint?.length ?? 1) < 7);
  if (!companies.length) return null;
  companies.sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0));
  const company = companies[0];
  const countries = Object.values(state.world.countries)
    .filter((country) => !company.footprint.includes(country.id))
    .filter((country) => policy.allowOverseasExpansion || country.id === company.countryId)
    .filter((country) => !policy.priorityCountries?.length || policy.priorityCountries.includes(country.id));
  if (!countries.length) return null;
  countries.sort((a, b) => {
    const gapA = state.world.markets[`${a.id}:${company.industryId}`]?.demand / Math.max(0.1, state.world.markets[`${a.id}:${company.industryId}`]?.supply ?? 1);
    const gapB = state.world.markets[`${b.id}:${company.industryId}`]?.demand / Math.max(0.1, state.world.markets[`${b.id}:${company.industryId}`]?.supply ?? 1);
    return gapB - gapA;
  });
  return { company, country: countries[0] };
}

function budgetForAction(state, rule, actionId, context) {
  const automation = ensureAutomationState(state);
  const policy = automation.group.policy;
  const key = monthKey(state);
  const spent = automation.spentByMonth[key] ?? 0;
  const group = state.world.groups[state.player.groupId];
  const remainingPolicy = Math.max(0, policy.maxMonthlyAutomationSpend - spent);
  if (['pauseInvestment', 'increaseDividend', 'adjustPrice', 'restructure'].includes(actionId)) {
    return 0;
  }
  const ruleBudget = rule.budget > 0 ? rule.budget : policy.requireApprovalAbove;
  const hardCap = rule.maxSpend > 0 ? rule.maxSpend : policy.requireApprovalAbove;
  const cashReserve = (group.assets ?? 0) * policy.minCashRatio;
  const availableCash = Math.max(0, (group.cash ?? 0) - cashReserve);
  let desired = Math.min(Math.max(0, ruleBudget), hardCap, remainingPolicy, availableCash);
  if (actionId === 'hireStaff' || actionId === 'trainStaff' || actionId === 'companyRnd') {
    const company = context.company;
    desired = Math.min(desired || ruleBudget || 2, company?.cash ?? desired);
  }
  return roundTo(Math.max(0, desired), 2);
}

function recordLog(state, entry) {
  const automation = ensureAutomationState(state);
  const record = {
    id: `auto-log-${automation.executionLog.length + 1}-${state.clock.tick}`,
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    ...entry,
  };
  automation.executionLog.unshift(record);
  if (automation.executionLog.length > MAX_LOG) automation.executionLog.pop();
  if (entry.status === 'executed') {
    state.world.stats.automationActions = (state.world.stats.automationActions ?? 0) + 1;
    state.world.automation.actionsExecuted = (state.world.automation.actionsExecuted ?? 0) + 1;
  }
  if (entry.status === 'blocked') {
    state.world.automation.actionsBlocked = (state.world.automation.actionsBlocked ?? 0) + 1;
  }
  return record;
}

function addRecommendation(state, { rule, action, context, amount, title, summary, payload }) {
  const automation = ensureAutomationState(state);
  if (automation.inbox.some((item) => item.status === 'pending' && item.ruleId === rule.id && item.targetId === (context.company?.id ?? context.region?.id ?? 'group'))) {
    return null;
  }
  const recommendation = {
    id: `rec-${automation.inbox.length + 1}-${state.clock.tick}`,
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    ruleId: rule.id,
    ruleName: rule.name,
    action,
    scope: rule.scope,
    targetId: context.company?.id ?? context.region?.id ?? 'group',
    targetName: context.company?.name ?? context.region?.name ?? state.world.groups[state.player.groupId].name,
    title,
    summary,
    amount,
    payload,
    approval: rule.approval,
    status: 'pending',
  };
  automation.inbox.unshift(recommendation);
  if (automation.inbox.length > MAX_INBOX) automation.inbox.pop();
  state.world.automation.recommendationsCreated =
    (state.world.automation.recommendationsCreated ?? 0) + 1;
  return recommendation;
}

function isMajorAction(action) {
  return MAJOR_ACTIONS.has(action);
}

function canSpend(state, amount) {
  if (!Number.isFinite(amount) || amount <= 0) return true;
  const automation = ensureAutomationState(state);
  const group = state.world.groups[state.player.groupId];
  const policy = automation.group.policy;
  const key = monthKey(state);
  const spent = automation.spentByMonth[key] ?? 0;
  return (
    spent + amount <= policy.maxMonthlyAutomationSpend + 0.001 &&
    (group.cash ?? 0) - amount >= (group.assets ?? 0) * policy.minCashRatio - 0.001 &&
    (group.debt ?? 0) / Math.max(1, group.valuation ?? 1) <= policy.maxDebtRatio + 0.001
  );
}

function markSpend(state, amount) {
  const automation = ensureAutomationState(state);
  const key = monthKey(state);
  automation.spentByMonth[key] = roundTo((automation.spentByMonth[key] ?? 0) + amount, 2);
}

async function executeAction(state, { action, context, amount, payload = {}, rule = null }) {
  const group = state.world.groups[state.player.groupId];
  let result = { ok: false, message: '动作未实现。' };
  if (action === 'investNewCompany') {
    if (!group.management || group.cash < amount) return { ok: false, message: '现金不足。' };
    const opportunity = payload.opportunity ?? chooseOpportunity(state, rule);
    if (!opportunity) return { ok: false, message: '没有符合条件的投资机会。' };
    const scale = amount >= 12 ? 'standard' : 'small';
    result = actionBuildCompany(state, {
      countryId: opportunity.country.id,
      regionId: opportunity.region.id,
      industryId: opportunity.industry.id,
      scale,
    });
  } else if (action === 'acquireCompany') {
    const target = payload.companyId
      ? state.world.companies[payload.companyId]
      : listAcquisitionTargets(state).find((item) => item.eligible && item.price <= amount)?.company;
    if (!target) return { ok: false, message: '没有符合预算的收购标的。' };
    result = actionAcquireCompany(state, { companyId: target.id });
  } else if (action === 'marketExpansion') {
    const choice = payload.companyId
      ? { company: state.world.companies[payload.companyId], country: COUNTRY_BY_ID[payload.countryId] }
      : chooseMarketExpansion(state, ensureAutomationState(state).group.policy);
    if (!choice?.company || !choice?.country) return { ok: false, message: '没有可进入的新市场。' };
    result = actionExpandMarket(state, { companyId: choice.company.id, countryId: choice.country.id });
  } else if (action === 'companyRnd') {
    const company = context.company;
    if (!company) return { ok: false, message: '没有目标公司。' };
    const spend = Math.min(amount, company.cash ?? 0, Math.max(0.5, (company.monthly?.revenue ?? 1) * 0.08));
    if (spend < 0.5) return { ok: false, message: '研发预算不足。' };
    company.cash = roundTo(company.cash - spend, 2);
    const gain = clamp(Math.sqrt(spend) * 0.8, 0.2, 3.4);
    company.technology = roundTo(clamp(company.technology + gain, 0, 99), 2);
    company.quality = roundTo(clamp(company.quality + gain * 0.5, 0, 99), 2);
    result = { ok: true, message: `研发投入 ${formatMoney(spend)}，技术 +${gain.toFixed(1)}。`, amount: spend };
  } else if (action === 'hireStaff') {
    const company = context.company;
    if (!company) return { ok: false, message: '没有目标公司。' };
    const needed = Math.max(0, (company.workforce?.requiredEmployees ?? 0) - (company.workforce?.employees ?? 0));
    const count = Math.min(Math.max(5, Math.round(needed * 0.12)), 80);
    result = hireEmployees(state, { companyId: company.id, count });
  } else if (action === 'trainStaff') {
    const company = context.company;
    if (!company) return { ok: false, message: '没有目标公司。' };
    result = trainEmployees(state, { companyId: company.id, amount: Math.max(0.2, Math.min(amount, 4)) });
  } else if (action === 'adjustPrice') {
    const company = context.company;
    if (!company) return { ok: false, message: '没有目标公司。' };
    const current = company.pricePosition ?? 1;
    const target = (company.monthly?.margin ?? 0) < 0.06 ? Math.min(1.22, current + 0.02) : Math.max(0.9, current - 0.01);
    company.pricePosition = roundTo(target, 3);
    result = { ok: true, message: `${company.name}价格定位调整为 ${(target * 100).toFixed(0)}%。`, amount: 0 };
  } else if (action === 'reduceDebt') {
    const amountPaid = Math.min(amount, group.cash ?? 0, group.debt ?? 0);
    if (amountPaid < 1) return { ok: false, message: '可还款金额不足。' };
    result = repayDebt(state, { ownerType: 'group', ownerId: group.id, amount: amountPaid });
    result.message = result.ok ? `提前偿还 ${formatMoney(result.paid)} 债务。` : result.message;
  } else if (action === 'increaseDividend') {
    state.player.strategy.dividendRate = roundTo(
      clamp((state.player.strategy.dividendRate ?? 0.15) + 0.05, 0, 0.6),
      3,
    );
    result = { ok: true, message: `分红率提高至 ${(state.player.strategy.dividendRate * 100).toFixed(0)}%。`, amount: 0 };
  } else if (action === 'pauseInvestment') {
    const automation = ensureAutomationState(state);
    automation.pausedUntilTick = Math.max(automation.pausedUntilTick ?? 0, state.clock.tick + 30 * Math.max(1, rule?.durationMonths ?? 1));
    result = { ok: true, message: '非必要投资已暂停，直到现金安全线恢复。', amount: 0 };
  } else if (action === 'restructure') {
    const company = context.company;
    if (!company) return { ok: false, message: '没有目标公司。' };
    const layoff = Math.max(1, Math.round((company.workforce?.employees ?? 0) * 0.08));
    const layoffResult = await import('./labor.js').then((module) =>
      module.layoffEmployees(state, { companyId: company.id, count: layoff }),
    );
    if (!layoffResult.ok) return layoffResult;
    company.capacity = roundTo(company.capacity * 0.95, 2);
    company.fixedCostRate = roundTo(company.fixedCostRate * 0.96, 5);
    company.distressed = true;
    result = { ok: true, message: `${company.name}完成重组：裁员 ${layoffResult.count}，产能缩减 5%。`, amount: layoffResult.cost };
  }
  return result;
}

function approvalForExecution(state, rule, action, amount, { context, title, summary, payload }) {
  const automation = ensureAutomationState(state);
  const group = state.world.groups[state.player.groupId];
  let level;
  if (rule.ownerScope === 'company' && context.company) {
    level = effectiveScopeForCompany(state, context.company).level;
  } else if (rule.ownerScope === 'subgroup') {
    level = automation.subgroups.find((item) => item.id === rule.ownerId)?.level ?? automation.group.level;
  } else if (rule.ownerScope === 'region') {
    level = automation.regional[rule.ownerId]?.level ?? automation.group.level;
  } else if (rule.scope === 'company' && context.company) {
    level = effectiveScopeForCompany(state, context.company).level;
  } else if (rule.scope === 'region' && context.region) {
    level = automation.regional[context.region.id]?.level ?? automation.group.level;
  } else {
    level = automation.group.level;
  }
  if (level <= 0) return { mode: 'none', level };
  if (
    rule.scope === 'group' &&
    automation.group.level === 0 &&
    group.companyIds?.some((id) => effectiveAutomationLevel(state, id) > 0)
  ) {
    return { mode: 'none', level: 0 };
  }
  if (level === 1) return { mode: 'suggest', level };
  if (rule.approval === 'board') {
    const approval = requestBoardApproval(state, {
      type: action === 'acquireCompany' ? 'acquisition' : 'strategy',
      amount,
      label: title,
      details: summary,
    });
    return { mode: approval.approved ? 'execute' : 'blocked', level, approval };
  }
  if (rule.approval === 'player' || rule.approval === 'suggest') return { mode: 'suggest', level };
  if (level === 2 && isMajorAction(action)) return { mode: 'suggest', level };
  if (!canSpend(state, amount)) return { mode: 'blocked', level };
  return { mode: 'execute', level };
}

function ruleTargetContext(rule) {
  return {
    scope: rule.scope,
    employee: rule.scope === 'company',
  };
}

function describeTrigger(rule) {
  const metric = AUTOMATION_METRICS.find((item) => item.id === rule.trigger.metric);
  const operator = RULE_OPERATORS.find((item) => item.id === rule.trigger.operator);
  return `${metric?.name ?? rule.trigger.metric} ${operator?.name ?? rule.trigger.operator} ${rule.trigger.threshold}`;
}

export function runPlayerAutomation(state, rng) {
  if (!state.player || state.clock.ended) return { executed: 0, recommendations: 0 };
  const automation = ensureAutomationState(state);
  if (!automation) return { executed: 0, recommendations: 0 };
  const group = state.world.groups[state.player.groupId];
  if (!group || group.status !== 'active') return { executed: 0, recommendations: 0 };
  if (state.clock.tick - (automation.lastRunTick ?? 0) < 30) {
    return { executed: 0, recommendations: 0 };
  }
  automation.lastRunTick = state.clock.tick;
  const key = monthKey(state);
  automation.spentByMonth[key] = automation.spentByMonth[key] ?? 0;
  for (const [oldKey] of Object.entries(automation.spentByMonth)) {
    if (oldKey !== key && Object.keys(automation.spentByMonth).length > 6) {
      delete automation.spentByMonth[oldKey];
    }
  }
  let executed = 0;
  let recommendations = 0;
  const groupRules = automation.group.rules ?? [];
  const ruleContexts = [];
  for (const rule of groupRules) {
    if (!rule.enabled) continue;
    for (const context of triggerContexts(state, rule)) ruleContexts.push({ rule, context, source: 'group' });
  }
  for (const [companyId, setting] of Object.entries(automation.companies)) {
    const company = state.world.companies[companyId];
    if (!company || company.status !== 'active') continue;
    for (const rule of setting.rules ?? []) {
      if (!rule.enabled) continue;
      ruleContexts.push({ rule, context: { type: 'company', company, group }, source: 'company' });
    }
    const scopeInfo = effectiveScopeForCompany(state, company);
    const level = scopeInfo.level;
    if (
      scopeInfo.source !== 'group' &&
      level !== automation.group.level &&
      automation.group.level > 0
    ) {
      const conflict = {
        tick: state.clock.tick,
        companyId: company.id,
        companyName: company.name,
        scope: scopeInfo.source,
        scopeLevel: level,
        groupLevel: automation.group.level,
        text: `${company.name}按${scopeInfo.source}层级 L${level} 执行，覆盖集团总部 L${automation.group.level}。`,
      };
      if (
        !automation.conflicts.some(
          (item) => item.companyId === company.id && item.scopeLevel === level && item.groupLevel === automation.group.level,
        )
      ) {
        automation.conflicts.push(conflict);
        if (automation.conflicts.length > 20) automation.conflicts.shift();
      }
    }
    if (level >= 2) {
      applyRoutineCompanyAutomation(state, company, setting, level, rng);
    }
  }
  for (const [regionId, setting] of Object.entries(automation.regional ?? {})) {
    if (setting.level == null || setting.level <= 0) continue;
    const region = state.world.regions[regionId];
    if (!region) continue;
    for (const rule of setting.rules ?? []) {
      if (!rule.enabled) continue;
      ruleContexts.push({ rule, context: { type: 'region', region, group }, source: 'region' });
    }
  }
  for (const subgroup of automation.subgroups ?? []) {
    for (const rule of subgroup.rules ?? []) {
      if (!rule.enabled) continue;
      for (const companyId of subgroup.companyIds ?? []) {
        const company = state.world.companies[companyId];
        if (!company || company.status !== 'active') continue;
        ruleContexts.push({ rule, context: { type: 'company', company, group }, source: 'subgroup' });
      }
    }
  }
  for (const { rule, context, source } of ruleContexts) {
    if (executed + recommendations >= MAX_ACTIONS_PER_MONTH) break;
    const value = metricValue(state, rule, context);
    const truth = compare(value, rule.trigger.operator, rule.trigger.threshold);
    const stateInfo = ruleStateFor(state, rule, context);
    if (!truth) {
      stateInfo.activeMonths = 0;
      continue;
    }
    stateInfo.activeMonths = stateInfo.lastTick === state.clock.tick ? stateInfo.activeMonths : stateInfo.activeMonths + 1;
    stateInfo.lastTick = state.clock.tick;
    if (stateInfo.activeMonths < Math.max(1, rule.durationMonths ?? 1)) continue;
    if (state.clock.tick - stateInfo.lastExecutedTick < Math.max(1, rule.frequencyMonths ?? 1) * 30) continue;
    const amount = budgetForAction(state, rule, rule.action, context);
    const title = `${rule.name} · ${context.company?.name ?? context.region?.name ?? '集团总部'}`;
    const summary = `${describeTrigger(rule)}，当前值 ${roundTo(value, 3)}。预算上限 ${formatMoney(amount)}。`;
    const payload = buildActionPayload(state, rule.action, context);
    const approval = approvalForExecution(state, rule, rule.action, amount, { context, title, summary, payload });
    if (approval.mode === 'none') continue;
    if (approval.mode === 'blocked') {
      recordLog(state, {
        status: 'blocked',
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        source,
        target: context.company?.name ?? context.region?.name ?? '集团',
        title,
        message: approval.approval?.message ?? '执行条件不满足（预算、现金或负债政策）。',
      });
      stateInfo.lastExecutedTick = state.clock.tick;
      continue;
    }
    if (approval.mode === 'suggest') {
      const rec = addRecommendation(state, {
        rule,
        action: rule.action,
        context,
        amount,
        title,
        summary: `${summary} ${approval.approval?.message ?? '等待你的批准。'}`,
        payload,
      });
      if (rec) {
        recommendations += 1;
        recordLog(state, {
          status: 'recommended',
          ruleId: rule.id,
          ruleName: rule.name,
          action: rule.action,
          source,
          target: rec.targetName,
          title,
          message: rec.summary,
          amount,
        });
      }
      stateInfo.lastExecutedTick = state.clock.tick;
      continue;
    }
    if (amount > 0 && !canSpend(state, amount)) {
      recordLog(state, {
        status: 'blocked',
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        source,
        target: context.company?.name ?? context.region?.name ?? '集团',
        title,
        message: '现金安全线或月度自动化预算阻止了执行。',
      });
      continue;
    }
    const result = executeActionSync(state, { action: rule.action, context, amount, payload, rule });
    if (result.ok) {
      if (amount > 0) markSpend(state, result.amount ?? amount);
      executed += 1;
      stateInfo.lastExecutedTick = state.clock.tick;
      recordLog(state, {
        status: 'executed',
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        source,
        target: context.company?.name ?? context.region?.name ?? '集团',
        title,
        message: result.message,
        amount: result.amount ?? amount,
      });
    } else {
      recordLog(state, {
        status: 'failed',
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        source,
        target: context.company?.name ?? context.region?.name ?? '集团',
        title,
        message: result.message,
      });
      stateInfo.lastExecutedTick = state.clock.tick;
    }
  }
  // L3 无规则时也会在政策范围内主动寻找增长机会。
  if (automation.group.level >= 3 && automation.group.policy.allowNewCompanies && (state.clock.tick - (automation.lastStrategicTick ?? 0) >= 180)) {
    const policy = automation.group.policy;
    const cashRatio = (group.cash ?? 0) / Math.max(1, group.assets ?? 0);
    const debtRatio = (group.debt ?? 0) / Math.max(1, group.valuation ?? 1);
    if (cashRatio > policy.minCashRatio && debtRatio < policy.maxDebtRatio) {
      const opportunity = chooseOpportunity(state, null);
      const size = Math.min(policy.requireApprovalAbove, Math.max(2, group.cash * 0.08));
      if (opportunity && canSpend(state, size)) {
        const result = executeActionSync(state, {
          action: 'investNewCompany',
          context: { group },
          amount: size,
          payload: { opportunity },
          rule: null,
        });
        if (result.ok) {
          markSpend(state, size);
          executed += 1;
          automation.lastStrategicTick = state.clock.tick;
          recordLog(state, {
            status: 'executed',
            ruleId: 'strategic-l3',
            ruleName: 'L3 战略投资',
            action: 'investNewCompany',
            source: 'group',
            target: opportunity.region.name,
            title: `自动评估在${opportunity.country.name}·${opportunity.industry.shortName}投资`,
            message: result.message,
            amount: size,
          });
        }
      }
    }
  }
  return { executed, recommendations };
}

function executeActionSync(state, { action, context, amount, payload, rule }) {
  // 内部执行器保持同步；动态 import() 只用于低频重组动作。
  const group = state.world.groups[state.player.groupId];
  const run = (() => {
    switch (action) {
      case 'investNewCompany': {
        if (!ensureAutomationState(state).group.policy.allowNewCompanies) {
          return { ok: false, message: '集团政策禁止新建企业。' };
        }
        const opportunity = payload.opportunity ?? chooseOpportunity(state, rule);
        if (!opportunity) return { ok: false, message: '没有符合条件的投资机会。' };
        const scale = amount >= 12 ? 'standard' : 'small';
        return actionBuildCompany(state, {
          countryId: opportunity.country.id,
          regionId: opportunity.region.id,
          industryId: opportunity.industry.id,
          scale,
        });
      }
      case 'acquireCompany': {
        if (!ensureAutomationState(state).group.policy.allowAcquisitions) {
          return { ok: false, message: '集团政策禁止收购。' };
        }
        const target = payload.companyId
          ? state.world.companies[payload.companyId]
          : listAcquisitionTargets(state).find((item) => item.eligible && item.price <= amount)?.company;
        if (!target) return { ok: false, message: '没有符合预算的收购标的。' };
        return actionAcquireCompany(state, { companyId: target.id });
      }
      case 'marketExpansion': {
        if (!ensureAutomationState(state).group.policy.allowOverseasExpansion) {
          return { ok: false, message: '集团政策限制海外扩张。' };
        }
        const choice = payload.companyId
          ? { company: state.world.companies[payload.companyId], country: COUNTRY_BY_ID[payload.countryId] }
          : chooseMarketExpansion(state, ensureAutomationState(state).group.policy);
        if (!choice?.company || !choice?.country) return { ok: false, message: '没有可进入的新市场。' };
        return actionExpandMarket(state, { companyId: choice.company.id, countryId: choice.country.id });
      }
      case 'companyRnd': {
        const company = context.company;
        if (!company) return { ok: false, message: '没有目标公司。' };
        const spend = Math.min(amount || 1, company.cash ?? 0, Math.max(0.5, (company.monthly?.revenue ?? 1) * 0.08));
        if (spend < 0.5) return { ok: false, message: '研发预算不足。' };
        company.cash = roundTo(company.cash - spend, 2);
        const gain = clamp(Math.sqrt(spend) * 0.8, 0.2, 3.4);
        company.technology = roundTo(clamp(company.technology + gain, 0, 99), 2);
        company.quality = roundTo(clamp(company.quality + gain * 0.5, 0, 99), 2);
        return { ok: true, message: `研发投入 ${formatMoney(spend)}，技术 +${gain.toFixed(1)}。`, amount: spend };
      }
      case 'hireStaff': {
        const company = context.company;
        if (!company) return { ok: false, message: '没有目标公司。' };
        const required = company.workforce?.requiredEmployees ?? company.employees ?? 0;
        const need = Math.max(0, required - (company.workforce?.employees ?? 0));
        const count = Math.max(5, Math.min(80, Math.round(need * 0.12 + 4)));
        return hireEmployees(state, { companyId: company.id, count });
      }
      case 'trainStaff': {
        const company = context.company;
        if (!company) return { ok: false, message: '没有目标公司。' };
        return trainEmployees(state, { companyId: company.id, amount: Math.max(0.2, Math.min(amount || 0.6, 3)) });
      }
      case 'adjustPrice': {
        const company = context.company;
        if (!company) return { ok: false, message: '没有目标公司。' };
        const current = company.pricePosition ?? 1;
        const target = (company.monthly?.margin ?? 0) < 0.06 ? Math.min(1.22, current + 0.02) : Math.max(0.9, current - 0.01);
        company.pricePosition = roundTo(target, 3);
        return { ok: true, message: `${company.name}价格定位调整为 ${(target * 100).toFixed(0)}%。`, amount: 0 };
      }
      case 'reduceDebt': {
        const amountPaid = Math.min(amount, group.cash ?? 0, group.debt ?? 0);
        if (amountPaid < 1) return { ok: false, message: '可还款金额不足。' };
        const result = repayDebt(state, { ownerType: 'group', ownerId: group.id, amount: amountPaid });
        return {
          ok: result.ok,
          message: result.ok ? `提前偿还 ${formatMoney(result.paid)} 债务。` : result.message,
          amount: result.paid,
        };
      }
      case 'increaseDividend': {
        if (!ensureAutomationState(state).group.policy.allowDividends) {
          return { ok: false, message: '集团政策冻结了分红调整。' };
        }
        state.player.strategy.dividendRate = roundTo(
          clamp((state.player.strategy.dividendRate ?? 0.15) + 0.05, 0, 0.6),
          3,
        );
        return { ok: true, message: `分红率提高至 ${(state.player.strategy.dividendRate * 100).toFixed(0)}%。`, amount: 0 };
      }
      case 'pauseInvestment': {
        const automation = ensureAutomationState(state);
        automation.pausedUntilTick = Math.max(
          automation.pausedUntilTick ?? 0,
          state.clock.tick + 30 * Math.max(1, rule?.durationMonths ?? 1),
        );
        return { ok: true, message: '非必要投资已暂停，直到现金安全线恢复。', amount: 0 };
      }
      case 'restructure': {
        const company = context.company;
        if (!company) return { ok: false, message: '没有目标公司。' };
        company.capacity = roundTo(company.capacity * 0.94, 2);
        company.fixedCostRate = roundTo(company.fixedCostRate * 0.95, 5);
        company.distressed = true;
        const layoff = Math.max(1, Math.round((company.workforce?.employees ?? 0) * 0.08));
        // 直接调整用工，避免同步执行器依赖异步模块。
        company.workforce.employees = Math.max(4, company.workforce.employees - layoff);
        company.employees = company.workforce.employees;
        company.staffingRatio = roundTo(
          clamp(company.workforce.employees / Math.max(1, company.workforce.requiredEmployees), 0.35, 1.15),
          4,
        );
        return { ok: true, message: `${company.name}完成重组：裁员 ${layoff} 人，产能缩减 6%。`, amount: 0 };
      }
      default:
        return { ok: false, message: '未知自动化动作。' };
    }
  })();
  return run;
}

function buildActionPayload(state, action, context) {
  if (action === 'investNewCompany') {
    const opportunity = chooseOpportunity(state, null);
    return { opportunity };
  }
  if (action === 'acquireCompany') {
    const target = listAcquisitionTargets(state).find((item) => item.eligible)?.company;
    return { companyId: target?.id ?? null };
  }
  if (action === 'marketExpansion') {
    const choice = chooseMarketExpansion(state, ensureAutomationState(state).group.policy);
    return { companyId: choice?.company?.id ?? null, countryId: choice?.country?.id ?? null };
  }
  if (context.company) return { companyId: context.company.id };
  return {};
}

function applyRoutineCompanyAutomation(state, company, setting, level, rng) {
  if (!company || company.status !== 'active') return;
  const preferences = setting.preferences ?? company.automationPreferences ?? cloneDefaultPreferences();
  const managerNoise = managerDecisionNoise(company, rng, 'pricing');
  const targetPrice =
    (preferences.pricing === 'discount'
      ? 0.92
      : preferences.pricing === 'premium'
        ? 1.12
        : preferences.pricing === 'dynamic'
          ? (company.monthly?.margin ?? 0) < 0.06
            ? 1.08
            : 0.98
          : 1) * managerNoise;
  const currentPrice = company.pricePosition ?? 1;
  const step = clamp((targetPrice - currentPrice) * 0.35, -0.015, 0.015);
  if (Math.abs(step) > 0.001) {
    company.pricePosition = roundTo(clamp(currentPrice + step, 0.82, 1.28), 3);
    company.priceHistory = company.priceHistory ?? [];
    company.priceHistory.push({ tick: state.clock.tick, position: company.pricePosition });
    if (company.priceHistory.length > 24) company.priceHistory.shift();
  }
  const targetMarketing = clamp(preferences.marketingRate ?? 0.045, 0.005, 0.14);
  company.marketingRate = roundTo(company.marketingRate + (targetMarketing - company.marketingRate) * 0.18, 4);
  company.inventory = company.inventory ?? {};
  company.inventory.targetMonths = clamp(Number(preferences.inventoryMonths ?? 1.2), 0.2, 6);
  company.production = company.production ?? {};
  company.production.maintenanceRate =
    preferences.maintenance === 'low' ? 0.006 : preferences.maintenance === 'high' ? 0.024 : 0.012;
  const baseRnd = company.rndBaseRate ?? company.rndRate ?? 0.03;
  const rndMultiplier =
    preferences.rnd === 'breakthrough' ? 1.6 : preferences.rnd === 'core' ? 1.15 : preferences.rnd === 'maintain' ? 0.75 : 1;
  company.rndRate = roundTo(clamp(baseRnd * rndMultiplier, 0.004, 0.16), 4);
  company.automationPreferences = preferences;
  company.lastAutomationTick = state.clock.tick;
  if (level >= 3 && company.manager) {
    // 低能力经理不会完美执行：技术提升有轻微波动。
    const skill = company.manager.skills?.rnd ?? 0.5;
    company.technology = roundTo(
      clamp(
        company.technology +
          (0.01 + skill * 0.035) * (0.8 + (company.rndRate ?? 0.03) * 2) * managerDecisionNoise(company, rng, 'rnd'),
        0,
        99,
      ),
      2,
    );
  }
}

export function approveAutomationRecommendation(state, recommendationId) {
  const automation = ensureAutomationState(state);
  const recommendation = automation?.inbox.find((item) => item.id === recommendationId);
  if (!recommendation) return { ok: false, message: '找不到这条自动化建议。' };
  if (recommendation.status !== 'pending') return { ok: false, message: '该建议已经处理。' };
  const group = state.world.groups[state.player.groupId];
  const approval = requestBoardApproval(state, {
    type: recommendation.action === 'acquireCompany' ? 'acquisition' : 'strategy',
    amount: recommendation.amount,
    label: recommendation.title,
    details: recommendation.summary,
  });
  if (!approval.approved) {
    recommendation.status = 'rejected';
    recommendation.resolvedTick = state.clock.tick;
    recordLog(state, {
      status: 'blocked',
      ruleId: recommendation.ruleId,
      ruleName: recommendation.ruleName,
      action: recommendation.action,
      source: 'manual',
      target: recommendation.targetName,
      title: recommendation.title,
      message: approval.message,
      amount: recommendation.amount,
    });
    return { ok: false, message: approval.message };
  }
  const context = {
    company: recommendation.targetId === 'group' ? null : state.world.companies[recommendation.targetId],
    region: recommendation.targetId === 'group' ? null : state.world.regions[recommendation.targetId],
    group,
  };
  const result = executeActionSync(state, {
    action: recommendation.action,
    context,
    amount: recommendation.amount,
    payload: recommendation.payload,
    rule: null,
  });
  recommendation.status = result.ok ? 'approved' : 'failed';
  recommendation.resolvedTick = state.clock.tick;
  recommendation.resultMessage = result.message;
  if (result.ok && (result.amount ?? recommendation.amount) > 0) {
    markSpend(state, result.amount ?? recommendation.amount);
  }
  recordLog(state, {
    status: result.ok ? 'executed' : 'failed',
    ruleId: recommendation.ruleId,
    ruleName: recommendation.ruleName,
    action: recommendation.action,
    source: 'manual-approval',
    target: recommendation.targetName,
    title: recommendation.title,
    message: result.message,
    amount: recommendation.amount,
  });
  return { ok: result.ok, message: result.message };
}

export function rejectAutomationRecommendation(state, recommendationId) {
  const automation = ensureAutomationState(state);
  const recommendation = automation?.inbox.find((item) => item.id === recommendationId);
  if (!recommendation) return { ok: false, message: '找不到这条建议。' };
  if (recommendation.status !== 'pending') return { ok: false, message: '该建议已经处理。' };
  recommendation.status = 'rejected';
  recommendation.resolvedTick = state.clock.tick;
  recordLog(state, {
    status: 'rejected',
    ruleId: recommendation.ruleId,
    ruleName: recommendation.ruleName,
    action: recommendation.action,
    source: 'player',
    target: recommendation.targetName,
    title: recommendation.title,
    message: '玩家驳回了建议。',
    amount: recommendation.amount,
  });
  return { ok: true, message: '建议已驳回。' };
}

export function automationOverview(state) {
  const automation = ensureAutomationState(state);
  if (!automation) return null;
  const group = state.world.groups[state.player.groupId];
  return {
    ...automation,
    group: {
      ...automation.group,
      levelInfo: AUTOMATION_LEVELS[automation.group.level] ?? AUTOMATION_LEVELS[0],
    },
    groupValuation: group.valuation,
    groups: state.world.groups,
    levels: AUTOMATION_LEVELS,
    metrics: AUTOMATION_METRICS,
    actions: AUTOMATION_ACTIONS,
    templates: [...automation.templates, ...automation.customTemplates],
    companies: Object.entries(automation.companies)
      .map(([companyId, setting]) => {
        const company = state.world.companies[companyId];
        if (!company || company.status !== 'active') return null;
        return {
          company,
          setting,
          effectiveLevel: effectiveScopeForCompany(state, company).level,
        };
      })
      .filter(Boolean),
    pendingRecommendations: automation.inbox.filter((item) => item.status === 'pending'),
    logs: automation.executionLog.slice(0, 40),
    conflicts: automation.conflicts.slice(-8),
  };
}

export function automationMetricDefinitions() {
  return AUTOMATION_METRICS;
}

export function automationActionDefinitions() {
  return AUTOMATION_ACTIONS;
}
