/**
 * 集团战略记忆。
 * ------------------------------------------------------------------
 * AI 不应无条件针对玩家，也不能像没有历史一样反复出售资产。记忆记录
 * 玩家对某集团控制权的连续侵蚀，并将它转化为出售溢价、现金防御、
 * 联盟寻求和市场反制。记忆会缓慢衰减，但不会被一次事件清空。
 */
import { clamp, roundTo } from '../core/format.js';

export function ensureGroupMemory(group) {
  group.memory = group.memory ?? {
    playerAggression: 0,
    lastAggressionTick: -99999,
    sellRestraint: 0,
    defensiveCashTarget: 0.08,
    allianceSeeking: 0,
    notes: [],
  };
  group.memory.notes = Array.isArray(group.memory.notes) ? group.memory.notes : [];
  return group.memory;
}

export function recordPlayerAggression(state, sellerGroupId, payload = {}) {
  const group = state.world.groups[sellerGroupId];
  if (!group) return null;
  const memory = ensureGroupMemory(group);
  memory.playerAggression = (memory.playerAggression ?? 0) + 1;
  memory.lastAggressionTick = state.clock.tick;
  memory.sellRestraint = roundTo(clamp((memory.sellRestraint ?? 0) + 0.16, 0, 1), 3);
  memory.defensiveCashTarget = roundTo(
    clamp((memory.defensiveCashTarget ?? 0.08) + 0.018, 0.08, 0.28),
    3,
  );
  memory.allianceSeeking = roundTo(clamp((memory.allianceSeeking ?? 0) + 0.2, 0, 1), 3);
  const note = {
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    kind: payload.kind ?? 'acquisition',
    target: payload.target ?? null,
    text:
      payload.text ??
      `玩家从本集团取得${payload.target ?? '一项资产'}，集团将提高出售门槛并保留更多现金。`,
  };
  memory.notes.push(note);
  if (memory.notes.length > 8) memory.notes.shift();
  const playerId = state.player?.groupId ?? 'grp-player';
  group.relations[playerId] = clamp((group.relations[playerId] ?? 0) - (payload.relationHit ?? 8), -100, 100);
  return memory;
}

export function recordMarketEntry(state, groupId, payload = {}) {
  const group = state.world.groups[groupId];
  if (!group) return null;
  const memory = ensureGroupMemory(group);
  memory.notes.push({
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    kind: payload.kind ?? 'market-entry',
    target: payload.target ?? null,
    text: payload.text ?? `集团进入${payload.countryId ?? '新的国家'}的${payload.industryId ?? '新产业'}市场。`,
  });
  if (memory.notes.length > 8) memory.notes.shift();
  memory.allianceSeeking = roundTo(clamp((memory.allianceSeeking ?? 0) + 0.04, 0, 1), 3);
  return memory;
}

export function recordCooperation(state, groupId, payload = {}) {
  const group = state.world.groups[groupId];
  if (!group) return null;
  const memory = ensureGroupMemory(group);
  memory.notes.push({
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    kind: 'cooperation',
    target: payload.target ?? null,
    text: payload.text ?? '集团与新伙伴建立了商业合作。',
  });
  if (memory.notes.length > 8) memory.notes.shift();
  memory.allianceSeeking = roundTo(clamp((memory.allianceSeeking ?? 0) - 0.08, 0, 1), 3);
  return memory;
}

export function memorySellPremium(state, sellerGroupId) {
  const group = state.world.groups[sellerGroupId];
  if (!group?.memory) return 0;
  return roundTo(clamp((group.memory.sellRestraint ?? 0) * 0.16, 0, 0.16), 4);
}

export function memoryDefensiveCashReserve(state, group) {
  const memory = group?.memory;
  if (!memory) return 0;
  return roundTo(clamp((memory.defensiveCashTarget ?? 0.08) * (group.valuation ?? 0), 0, 80), 2);
}

export function decayGroupMemoryMonth(state) {
  for (const group of Object.values(state.world.groups)) {
    const memory = group.memory;
    if (!memory) continue;
    memory.sellRestraint = roundTo(Math.max(0, (memory.sellRestraint ?? 0) - 0.006), 3);
    memory.allianceSeeking = roundTo(Math.max(0, (memory.allianceSeeking ?? 0) - 0.012), 3);
    memory.defensiveCashTarget = roundTo(
      clamp((memory.defensiveCashTarget ?? 0.08) - 0.001, 0.08, 0.28),
      3,
    );
  }
}

export function memoryNarrative(group) {
  if (!group?.memory?.notes?.length) return null;
  return [...group.memory.notes].reverse();
}
