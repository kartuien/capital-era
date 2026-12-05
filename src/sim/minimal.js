/**
 * 极简事件模式的初始经营配置。
 * 不是另一套经济规则：只是把玩家集团交给一组保守、可观察的自动化策略。
 */
import { COMPANY_AUTOMATION_TEMPLATES, DEFAULT_GROUP_POLICY, cloneDefaultPreferences } from '../data/automation.js';

export function configureMinimalAutomation(state) {
  if (!state?.player || !state.world) return state;
  if (state.player.minimalConfigured) return state;
  const group = state.world.groups[state.player.groupId];
  if (!group) return state;
  const automation = state.player.automation;
  if (!automation) return state;
  const template = COMPANY_AUTOMATION_TEMPLATES.find((item) => item.id === 'steady') ?? COMPANY_AUTOMATION_TEMPLATES[0];
  automation.group.level = 3;
  automation.group.policy = {
    ...DEFAULT_GROUP_POLICY,
    minCashRatio: 0.25,
    maxDebtRatio: 0.38,
    rndRatio: 0.07,
    riskLimit: 0.48,
    largeAcquisitionThreshold: 999,
    requireApprovalAbove: 999,
    maxMonthlyAutomationSpend: 8,
    allowOverseasExpansion: false,
    allowAcquisitions: false,
    allowNewCompanies: true,
    allowDividends: false,
    priorityIndustries: group.preferredIndustries ?? [],
  };
  for (const companyId of group.companyIds ?? []) {
    const company = state.world.companies[companyId];
    if (!company) continue;
    const entry = automation.companies[companyId] ?? {
      levelOverride: null,
      useGroupRules: true,
      templateId: 'steady',
      preferences: cloneDefaultPreferences(),
      rules: [],
      lastRunTick: 0,
    };
    entry.levelOverride = 3;
    entry.useGroupRules = true;
    entry.templateId = template.id;
    entry.preferences = { ...cloneDefaultPreferences(), ...template.preferences };
    automation.companies[companyId] = entry;
    company.automationPreferences = { ...entry.preferences };
  }
  state.player.minimalConfigured = true;
  state.player.guide = state.player.guide ?? { active: false, step: 0 };
  return state;
}
