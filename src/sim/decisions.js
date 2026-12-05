/**
 * 决策事件运行时。
 * 牌库定义在 data/decisionDeck.js；这里只负责选目标、触发、结算与新闻记录。
 */
import { COUNTRIES } from '../data/countries.js';
import { INDUSTRIES } from '../data/industries.js';
import { DECISION_EVENT_BY_ID, DECISION_EVENTS } from '../data/decisionDeck.js';
import { RNG } from '../core/rng.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export function ensureDecisionState(state) {
  if (!state?.world) return;
  state.world.decisionEvents = Array.isArray(state.world.decisionEvents) ? state.world.decisionEvents : [];
  state.world.decisionLog = Array.isArray(state.world.decisionLog) ? state.world.decisionLog : [];
  state.world.decisionCooldowns = state.world.decisionCooldowns ?? {};
  state.world.decisionSequence = state.world.decisionSequence ?? 0;
}

function playerGroup(state) {
  return state.world?.groups?.[state.player?.groupId];
}

function activePlayerCompanies(state) {
  const group = playerGroup(state);
  return (group?.companyIds ?? [])
    .map((id) => state.world.companies[id])
    .filter((company) => company?.status === 'active');
}

function pickTarget(state, definition, rng) {
  const companies = activePlayerCompanies(state);
  const rivals = Object.values(state.world.groups).filter(
    (group) => group.id !== state.player.groupId && group.status !== 'acquired' && group.status !== 'bankrupt',
  );
  const context = {
    company: null,
    rival: null,
    countryId: state.config.basic.hqCountryId,
    regionId: null,
    industryId: null,
  };
  if (definition.target === 'company' || definition.target === 'none') {
    context.company = companies.length ? rng.pick(companies) : null;
  }
  if (definition.target === 'company' && !context.company) return null;
  if (definition.target === 'rival') {
    context.rival = rivals.length ? rng.pick(rivals) : null;
    if (!context.rival) return null;
    context.company = companies.length ? rng.pick(companies) : null;
  }
  if (definition.target === 'country') {
    const country = rng.pick(COUNTRIES);
    context.countryId = country.id;
    context.regionId = state.world.regions?.[Object.keys(state.world.regions).find((id) => id.startsWith(`${country.id}-`))]?.id ?? null;
  }
  if (definition.target === 'industry') {
    const industry = rng.pick(INDUSTRIES);
    context.industryId = industry.id;
    context.countryId = state.config.basic.hqCountryId;
  }
  if (!context.industryId && context.company) context.industryId = context.company.industryId;
  if (!context.regionId && context.company) context.regionId = context.company.regionId;
  return context;
}

function contextFor(state, instance) {
  return {
    company: state.world.companies[instance.companyId] ?? null,
    rival: state.world.groups[instance.rivalId] ?? null,
    countryId: instance.countryId ?? state.config.basic.hqCountryId,
    regionId: instance.regionId ?? null,
    industryId: instance.industryId ?? null,
  };
}

export function decisionContext(state, instance) {
  return contextFor(state, instance);
}

export function pendingDecisionEvents(state) {
  ensureDecisionState(state);
  return state.world.decisionEvents.filter((item) => !item.resolved);
}

export function decisionDefinition(instance) {
  return DECISION_EVENT_BY_ID[instance?.definitionId] ?? null;
}

/**
 * 每月执行：有概率把一张决策牌放到玩家桌上。
 * 不消耗世界模拟的长期随机数；使用 engine RNG 以保持同一种子可复现。
 */
export function runDecisionEventsMonth(state, rng) {
  ensureDecisionState(state);
  if (!state.player?.groupId) return null;
  const pending = pendingDecisionEvents(state);
  if (pending.length >= 3) return null;
  const chance = state.config?.basic?.minimalMode ? 0.72 : 0.46;
  if (!rng.bool(chance)) return null;
  const eligible = DECISION_EVENTS.filter((definition) => {
    if (pending.some((instance) => instance.definitionId === definition.id)) return false;
    const cooldown = state.world.decisionCooldowns[definition.id] ?? -99999;
    if (state.clock.tick - cooldown < 6 * 30) return false;
    if (definition.condition && !definition.condition(state, { company: null, rival: null, countryId: state.config.basic.hqCountryId })) {
      // 目标相关条件需要先选目标；先做一次临时选择再判断。
      const probe = pickTarget(state, definition, rng);
      if (!probe || !definition.condition(state, probe)) return false;
      return true;
    }
    return true;
  });
  if (!eligible.length) return null;
  const definition = rng.pick(eligible);
  const context = pickTarget(state, definition, rng);
  if (!context || (definition.condition && !definition.condition(state, context))) return null;
  const instance = {
    id: `decision-${state.clock.tick}-${state.world.decisionSequence + 1}`,
    definitionId: definition.id,
    createdTick: state.clock.tick,
    createdYear: state.clock.year,
    companyId: context.company?.id ?? null,
    rivalId: context.rival?.id ?? null,
    countryId: context.countryId,
    regionId: context.regionId,
    industryId: context.industryId,
    resolved: false,
  };
  state.world.decisionSequence += 1;
  state.world.decisionEvents.push(instance);
  state.world.decisionCooldowns[definition.id] = state.clock.tick;
  pushEvent(state, {
    type: 'decision',
    severity: definition.tone === 'negative' ? 'warning' : definition.tone === 'positive' ? 'positive' : 'info',
    headline: `待你拍板：${definition.title}`,
    body: `${definition.text(context)} 这是一个需要你选择路径的商业事件。`,
    tags: ['决策', definition.eyebrow],
    groupIds: [state.player.groupId],
    countryIds: [context.countryId],
    companyIds: context.company ? [context.company.id] : [],
  });
  return instance;
}

function applyCompanyEffect(company, effect) {
  if (!company) return;
  if (effect.field === 'managerLose') {
    company.manager = null;
    return;
  }
  if (effect.field === 'capacity') {
    const factor = effect.multiplier ?? 1 + (effect.amount ?? 0);
    company.capacity = roundTo(Math.max(0.5, company.capacity * factor), 2);
    company.nominalCapacity = roundTo(Math.max(0.5, (company.nominalCapacity ?? company.capacity) * factor), 2);
    return;
  }
  if (effect.field === 'efficiency') {
    company.efficiency = roundTo(clamp((company.efficiency ?? 0.6) + (effect.amount ?? 0), 0.2, 0.98), 3);
    return;
  }
  if (effect.field === 'unitCostRate' || effect.field === 'costIndex') {
    company.unitCostRate = roundTo(clamp((company.unitCostRate ?? 0.6) + (effect.amount ?? 0), 0.2, 0.95), 4);
    return;
  }
  if (['brand', 'quality', 'technology'].includes(effect.field)) {
    company[effect.field] = Math.round(clamp((company[effect.field] ?? 50) + (effect.amount ?? 0), 0, 100));
  }
}

function applyMarketEffect(state, instance, effect) {
  const fallbackCompany = (state.world.groups[state.player.groupId]?.companyIds ?? [])
    .map((id) => state.world.companies[id])
    .find((company) => company?.status === 'active');
  const industryId = effect.industryId ?? instance.industryId ?? fallbackCompany?.industryId;
  if (!industryId) return;
  state.world.effects = state.world.effects ?? [];
  state.world.effects.push({
    type: 'industryBoom',
    industryId,
    multiplier: clamp(1 + (effect.demandPct ?? 0.08), 0.55, 1.6),
    untilTick: state.clock.tick + Math.max(1, effect.months ?? 3) * 30,
    label: effect.label ?? '决策事件带来的行业需求变化',
  });
}

function applyEffect(state, instance, group, effect) {
  switch (effect.type) {
    case 'cash':
      group.cash = roundTo(Math.max(0, group.cash + (effect.amount ?? 0)), 2);
      break;
    case 'debt':
      group.debt = roundTo(Math.max(0, (group.debt ?? 0) + (effect.amount ?? 0)), 2);
      group.legacyDebt = roundTo(Math.max(0, (group.legacyDebt ?? group.debt ?? 0) + (effect.amount ?? 0)), 2);
      break;
    case 'prestige':
      state.player.prestige = clamp((state.player.prestige ?? 50) + (effect.amount ?? 0), 0, 100);
      break;
    case 'board':
      if (state.player.board) state.player.board.confidence = clamp((state.player.board.confidence ?? 60) + (effect.amount ?? 0), 0, 100);
      break;
    case 'familyAbility': {
      const members = state.player.family?.members ?? [];
      const heir = members.filter((member) => member.alive && member.age >= 18).sort((a, b) => b.ability - a.ability)[0];
      if (heir) heir.ability = clamp(heir.ability + (effect.amount ?? 0), 10, 99);
      break;
    }
    case 'relation': {
      const rival = state.world.groups[instance.rivalId];
      if (rival) {
        group.relations = group.relations ?? {};
        rival.relations = rival.relations ?? {};
        const next = clamp((group.relations[rival.id] ?? 0) + (effect.amount ?? 0), -100, 100);
        group.relations[rival.id] = next;
        rival.relations[group.id] = next;
      }
      break;
    }
    case 'company':
      applyCompanyEffect(state.world.companies[instance.companyId], effect);
      break;
    case 'market':
      applyMarketEffect(state, instance, effect);
      break;
    case 'tax': {
      const country = state.world.countries[effect.countryId ?? instance.countryId];
      if (country) country.taxRate = clamp((country.taxRate ?? 0.25) + (effect.delta ?? 0), 0.05, 0.45);
      break;
    }
    default:
      break;
  }
}

function applyEffects(state, instance, group, effects = []) {
  for (const effect of effects) applyEffect(state, instance, group, effect);
}

export function resolveDecisionEvent(state, instanceId, choiceId) {
  ensureDecisionState(state);
  const group = playerGroup(state);
  const instance = state.world.decisionEvents.find((item) => item.id === instanceId && !item.resolved);
  if (!group || !instance) return { ok: false, message: '这张决策牌已经失效。' };
  const definition = decisionDefinition(instance);
  const choice = definition?.choices.find((item) => item.id === choiceId);
  if (!definition || !choice) return { ok: false, message: '这个选项不存在。' };
  const cost = Math.max(0, choice.cost ?? 0);
  if (cost > group.cash) return { ok: false, message: `现金不足，需要 ${cost.toFixed(2)}M¤。` };
  if (cost > 0) group.cash = roundTo(group.cash - cost, 2);
  let outcome = '按你的判断执行。';
  applyEffects(state, instance, group, choice.effects);
  if (choice.risk) {
    const rng = new RNG(`${state.config.basic.seed}:decision:${instance.id}:${choice.id}`);
    const success = rng.bool(choice.risk.chance ?? 0.5);
    applyEffects(state, instance, group, success ? choice.risk.success : choice.risk.fail);
    outcome = success ? '风险押注成功。' : '风险押注失败，代价由集团承担。';
  }
  instance.resolved = true;
  instance.resolvedTick = state.clock.tick;
  instance.choiceId = choice.id;
  instance.outcome = outcome;
  state.world.decisionLog.unshift({
    id: instance.id,
    definitionId: definition.id,
    title: definition.title,
    choiceId: choice.id,
    choiceLabel: choice.label,
    tick: state.clock.tick,
    year: state.clock.year,
    outcome,
    cost,
  });
  state.world.decisionLog = state.world.decisionLog.slice(0, 80);
  pushEvent(state, {
    type: 'decision',
    severity: choice.risk ? 'warning' : 'positive',
    headline: `你拍板：${definition.title} → ${choice.label}`,
    body: `${outcome}${cost > 0 ? ` 支付了 ${cost.toFixed(2)}M¤。` : ''}`,
    tags: ['决策', definition.eyebrow],
    groupIds: [state.player.groupId],
  });
  // 从待办队列移除，保留历史记录。
  state.world.decisionEvents = state.world.decisionEvents.filter((item) => item.id !== instance.id);
  return { ok: true, message: `${definition.title}：${choice.label}。${outcome}`, instance, definition, choice };
}

export function decisionLog(state) {
  ensureDecisionState(state);
  return state.world.decisionLog ?? [];
}

/**
 * 给新世界放一张“第一天”的决策牌，让玩家立刻知道这不是纯报表游戏。
 * 不写入冷却，不消耗模拟随机数。
 */
export function seedIntroDecision(state) {
  ensureDecisionState(state);
  if (!state.player?.groupId) return null;
  if (state.world.decisionEvents.some((item) => item.definitionId === 'inauguration')) return null;
  const instance = {
    id: `decision-intro-${state.clock.tick}`,
    definitionId: 'inauguration',
    createdTick: state.clock.tick,
    createdYear: state.clock.year,
    companyId: null,
    rivalId: null,
    countryId: state.config.basic.hqCountryId,
    regionId: null,
    industryId: null,
    resolved: false,
  };
  state.world.decisionEvents.push(instance);
  state.world.decisionCooldowns.inauguration = state.clock.tick;
  return instance;
}
