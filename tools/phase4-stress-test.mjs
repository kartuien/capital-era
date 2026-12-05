/**
 * 自动化压力测试：10 / 50 / 100 家公司的资金、执行与性能边界。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { COMPANY_AUTOMATION_TEMPLATES, cloneDefaultPreferences } from '../src/data/automation.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const results = [];

function buildState(companyCount) {
  const state = generateWorld(createDefaultConfig({ presetId: 'sandbox', seed: `STRESS-${companyCount}` }));
  const group = state.world.groups[state.player.groupId];
  const base = group.companyIds.map((id) => state.world.companies[id]).find(Boolean);
  if (!base) return state;
  const template = COMPANY_AUTOMATION_TEMPLATES.find((item) => item.id === 'steady');
  group.cash = 160;
  for (let index = group.companyIds.length; index < companyCount; index += 1) {
    const clone = structuredClone(base);
    clone.id = `co-stress-${index + 1}`;
    clone.name = `${base.name}·分部 ${index + 1}`;
    clone.groupId = group.id;
    clone.controllingGroupId = group.id;
    clone.isPlayerOwned = true;
    clone.status = 'active';
    clone.assets = 4 + (index % 11) * 1.4;
    clone.liabilities = clone.assets * 0.08;
    clone.cash = 0.5;
    clone.capacity = 3 + (index % 7) * 0.8;
    clone.nominalCapacity = clone.capacity;
    clone.employees = 30 + (index % 40);
    clone.marketShare = 0;
    clone.footprint = [clone.countryId];
    clone.monthly = { revenue: 0, costs: 0, profit: 0, tax: 0, interest: 0 };
    clone.ttm = { revenue: 0, profit: 0 };
    clone.upgradeLevel = 0;
    clone.manager = null;
    clone.contracts = [];
    clone.automationPreferences = { ...cloneDefaultPreferences(), ...template.preferences };
    state.world.companies[clone.id] = clone;
    group.companyIds.push(clone.id);
  }
  group.automation = group.automation ?? {};
  state.player.automation.group.level = 3;
  state.player.automation.group.policy.minCashRatio = 0.25;
  state.player.automation.group.policy.maxDebtRatio = 0.35;
  state.player.automation.group.policy.maxMonthlyAutomationSpend = 6;
  state.player.automation.group.policy.allowAcquisitions = false;
  state.player.automation.group.policy.requireApprovalAbove = 999;
  for (const companyId of group.companyIds) {
    const company = state.world.companies[companyId];
    if (!company) continue;
    state.player.automation.companies[companyId] = {
      levelOverride: 3,
      useGroupRules: true,
      templateId: 'steady',
      preferences: { ...cloneDefaultPreferences(), ...template.preferences },
      rules: [],
      lastRunTick: 0,
    };
  }
  return state;
}

for (const count of [10, 50, 100, 140]) {
  const state = buildState(count);
  const group = state.world.groups[state.player.groupId];
  const start = performance.now();
  const engine = createEngine(state);
  engine.advanceDays(60);
  const elapsed = Math.round(performance.now() - start);
  const companies = Object.values(state.world.companies).filter((company) => company.isPlayerOwned && company.status === 'active');
  const badCash = companies.filter((company) => !Number.isFinite(company.cash) || company.cash < 0).length;
  const badAssets = companies.filter((company) => !Number.isFinite(company.assets) || company.assets < 0).length;
  const log = state.player.automation.executionLog ?? [];
  const duplicateIds = log.length - new Set(log.map((entry) => entry.id ?? `${entry.tick}-${entry.action}-${entry.companyId}`)).size;
  results.push({
    companies: companies.length,
    elapsedMs: elapsed,
    cash: Math.round(group.cash * 100) / 100,
    badCash,
    badAssets,
    logEntries: log.length,
    duplicateActionIds: duplicateIds,
  });
  check(companies.length >= Math.min(count, 10), `${count} 家公司压力场景应保留企业`);
  check(badCash === 0, `${count} 家公司：现金不能为负或 NaN`);
  check(badAssets === 0, `${count} 家公司：资产不能为负或 NaN`);
  check(group.cash >= 0 && Number.isFinite(group.cash), `${count} 家公司：集团现金必须安全`);
  check(elapsed < 15000, `${count} 家公司：两个月结算不应卡死（实际 ${elapsed}ms）`);
  check(duplicateIds === 0, `${count} 家公司：自动化日志不应重复同一动作`);
}

console.log(JSON.stringify({ summary: { failures: failures.length, scenarios: results }, failures }, null, 2));
if (failures.length) process.exit(1);
