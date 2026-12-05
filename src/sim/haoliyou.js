/**
 * 好丽友岛与咕猪战争。
 * 岛屿位于猪猪国与咕咕鸡国之间，每隔数年爆发一次归属战争。
 * 玩家可以出资助战；胜利方会查收敌对国企业的岛内资产。
 */
import { HAOLIYOU_ISLAND } from '../data/regions.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export const HAOLIYOU_WAR = Object.freeze({
  regionId: 'haoliyou-island',
  belligerents: ['zhuzhu', 'guguji'],
  intervalDays: 4 * 360,
  durationDays: 90,
  firstWarTick: 3 * 360,
});

function ownerId(state) {
  return state.world.regions?.[HAOLIYOU_WAR.regionId]?.countryId ?? 'zhuzhu';
}

export function ensureHaoliyou(state) {
  if (!state?.world) return null;
  const region = state.world.regions?.[HAOLIYOU_WAR.regionId];
  if (!region) return null;
  region.contested = true;
  region.ownerCountryId = region.ownerCountryId ?? region.countryId ?? 'zhuzhu';
  state.world.haoliyou = state.world.haoliyou ?? {
    regionId: HAOLIYOU_WAR.regionId,
    ownerCountryId: region.ownerCountryId,
    active: false,
    startTick: null,
    endTick: null,
    nextWarTick: HAOLIYOU_WAR.firstWarTick,
    warNumber: 0,
    support: { zhuzhu: 0, guguji: 0 },
    playerSupportSide: null,
    playerSupportTotal: 0,
    lastResult: null,
    history: [],
  };
  state.world.haoliyou.history = Array.isArray(state.world.haoliyou.history) ? state.world.haoliyou.history : [];
  state.world.haoliyou.support = state.world.haoliyou.support ?? { zhuzhu: 0, guguji: 0 };
  return state.world.haoliyou;
}

export function islandCompanies(state) {
  return Object.values(state.world.companies ?? {}).filter(
    (company) => company.status === 'active' && company.regionId === HAOLIYOU_WAR.regionId,
  );
}

export function warSideName(side) {
  return side === 'zhuzhu' ? '猪猪国' : side === 'guguji' ? '咕咕鸡国' : side;
}

function aiCountryPower(state, side) {
  return Object.values(state.world.groups ?? {})
    .filter((group) => !group.isPlayer && group.countryId === side && group.status === 'active')
    .reduce((total, group) => total + (group.valuation ?? 0), 0) / 80;
}

export function warPower(state, side) {
  const war = ensureHaoliyou(state);
  const ownCompanies = islandCompanies(state).filter((company) => company.countryId === side);
  const companyPower = ownCompanies.reduce((total, company) => total + (company.assets ?? 0) / 8, 0);
  return roundTo(20 + aiCountryPower(state, side) + companyPower + (war?.support?.[side] ?? 0), 2);
}

export function warSummary(state) {
  const war = ensureHaoliyou(state);
  if (!war) return null;
  const region = state.world.regions[HAOLIYOU_WAR.regionId];
  const owner = region?.countryId ?? war.ownerCountryId;
  return {
    ...war,
    region,
    ownerCountryId: owner,
    challengerCountryId: owner === 'zhuzhu' ? 'guguji' : 'zhuzhu',
    daysToWar: war.active ? 0 : Math.max(0, (war.nextWarTick ?? 0) - state.clock.tick),
    daysToEnd: war.active ? Math.max(0, (war.endTick ?? 0) - state.clock.tick) : 0,
    powers: {
      zhuzhu: warPower(state, 'zhuzhu'),
      guguji: warPower(state, 'guguji'),
    },
    companies: islandCompanies(state),
  };
}

function pushWarEvent(state, severity, headline, body) {
  pushEvent(state, {
    type: 'war',
    severity,
    headline,
    body,
    tags: ['好丽友岛', '咕猪战争', '地缘冲突'],
    groupIds: [state.player?.groupId].filter(Boolean),
    countryIds: [...HAOLIYOU_WAR.belligerents],
  });
}

function startWar(state) {
  const war = ensureHaoliyou(state);
  const region = state.world.regions[HAOLIYOU_WAR.regionId];
  war.active = true;
  war.startTick = state.clock.tick;
  war.endTick = state.clock.tick + HAOLIYOU_WAR.durationDays;
  war.warNumber += 1;
  war.support = { zhuzhu: 0, guguji: 0 };
  war.playerSupportSide = null;
  war.playerSupportTotal = 0;
  pushWarEvent(
    state,
    'warning',
    `第 ${war.warNumber} 次咕猪战争爆发：${warSideName(region.countryId)}控制好丽友岛`,
    '猪猪国与咕咕鸡国围绕好丽友岛的归属再次开战。岛上企业必须选边，或等待胜利者查收资产。玩家可以在战争期间出资支持一方。',
  );
}

function chooseWinner(state, rng) {
  const war = ensureHaoliyou(state);
  const zhuzhu = warPower(state, 'zhuzhu') + rng.range(-8, 8);
  const guguji = warPower(state, 'guguji') + rng.range(-8, 8);
  if (Math.abs(zhuzhu - guguji) < 0.01) return rng.bool() ? 'zhuzhu' : 'guguji';
  return zhuzhu > guguji ? 'zhuzhu' : 'guguji';
}

function resolveWar(state, rng) {
  const war = ensureHaoliyou(state);
  const region = state.world.regions[HAOLIYOU_WAR.regionId];
  const oldOwner = region.countryId ?? war.ownerCountryId;
  const winner = chooseWinner(state, rng);
  const loser = winner === 'zhuzhu' ? 'guguji' : 'zhuzhu';
  region.countryId = winner;
  region.ownerCountryId = winner;
  war.ownerCountryId = winner;
  war.active = false;
  war.nextWarTick = state.clock.tick + HAOLIYOU_WAR.intervalDays;
  let seizedAssets = 0;
  let seizedCompanies = 0;
  for (const company of islandCompanies(state)) {
    if (company.countryId === winner) continue;
    const playerAligned = company.groupId === state.player?.groupId && war.playerSupportSide === winner;
    if (playerAligned) {
      company.warAlignedSide = winner;
      continue;
    }
    const loss = roundTo((company.assets ?? 0) * 0.45, 2);
    company.assets = roundTo(Math.max(0, (company.assets ?? 0) - loss), 2);
    company.liabilities = roundTo(Math.min(company.liabilities ?? 0, company.assets * 0.72), 2);
    company.cash = roundTo((company.cash ?? 0) * 0.2, 2);
    company.seizedTick = state.clock.tick;
    company.seizureLoss = roundTo((company.seizureLoss ?? 0) + loss, 2);
    company.warAlignedSide = loser;
    seizedAssets += loss;
    seizedCompanies += 1;
    pushWarEvent(
      state,
      'negative',
      `${warSideName(winner)}查收${company.name}在好丽友岛的资产`,
      `战争结束，${warSideName(winner)}取得好丽友岛。${company.name}的原属国是${warSideName(company.countryId)}，被查收 ${roundTo(loss, 2)}M¤ 岛内资产。`,
    );
  }
  region.influence = region.influence ?? {};
  region.influence[state.player?.groupId] = (region.influence[state.player?.groupId] ?? 0) * 0.7;
  war.lastResult = {
    tick: state.clock.tick,
    year: state.clock.year,
    winner,
    loser,
    oldOwner,
    seizedCompanies,
    seizedAssets: roundTo(seizedAssets, 2),
    playerSupportSide: war.playerSupportSide,
    playerSupportTotal: war.playerSupportTotal,
  };
  war.history.unshift(war.lastResult);
  war.history = war.history.slice(0, 8);
  pushWarEvent(
    state,
    winner === oldOwner ? 'neutral' : 'positive',
    `第 ${war.warNumber} 次咕猪战争结束：${warSideName(winner)}控制好丽友岛`,
    `战争结束。${warSideName(winner)}取得岛屿控制权；${seizedCompanies} 家企业被查收，累计 ${seizedAssets.toFixed(2)}M¤ 资产被没收。${war.playerSupportSide ? `你支持了${warSideName(war.playerSupportSide)}，${war.playerSupportSide === winner ? '你的岛内资产获得豁免。' : '你的支持没有换来胜利。'}` : ''}`,
  );
  war.playerSupportTotal = 0;
  return war.lastResult;
}

export function runHaoliyouMonth(state, rng) {
  const war = ensureHaoliyou(state);
  if (!war) return null;
  if (war.active) {
    if (state.clock.tick >= war.endTick) return resolveWar(state, rng);
    return null;
  }
  if (state.clock.tick >= war.nextWarTick) {
    startWar(state);
    return war;
  }
  return null;
}

export function supportHaoliyouWar(state, side, amount) {
  const war = ensureHaoliyou(state);
  const group = state.world.groups[state.player?.groupId];
  if (!war || !group) return { ok: false, message: '战争状态不可用。' };
  if (!war.active) return { ok: false, message: '当前没有正在进行的咕猪战争。' };
  if (!HAOLIYOU_WAR.belligerents.includes(side)) return { ok: false, message: '只能支持猪猪国或咕咕鸡国。' };
  const numeric = roundTo(Number(amount), 2);
  if (!Number.isFinite(numeric) || numeric < 1) return { ok: false, message: '至少投入 1M¤ 支持。' };
  if (group.cash < numeric) return { ok: false, message: `现金不足，需要 ${numeric.toFixed(2)}M¤。` };
  group.cash = roundTo(group.cash - numeric, 2);
  war.support[side] = roundTo((war.support[side] ?? 0) + numeric * 2.4, 2);
  war.playerSupportSide = side;
  war.playerSupportTotal = roundTo((war.playerSupportTotal ?? 0) + numeric, 2);
  for (const company of islandCompanies(state)) {
    if (company.groupId === group.id) company.warAlignedSide = side;
  }
  pushEvent(state, {
    type: 'war',
    severity: 'neutral',
    headline: `${group.name}向${warSideName(side)}提供战争资金`,
    body: `集团投入 ${numeric.toFixed(2)}M¤ 支持${warSideName(side)}。战争结束后，如果这一方胜利，集团在好丽友岛的资产将获得豁免；如果失败，资产仍可能被查收。`,
    tags: ['好丽友岛', '咕猪战争', '选边'],
    groupIds: [group.id],
    countryIds: [side],
  });
  return { ok: true, message: `已投入 ${numeric.toFixed(2)}M¤ 支持${warSideName(side)}。`, side, amount: numeric };
}

export function islandDossier(state) {
  const region = state.world.regions[HAOLIYOU_WAR.regionId];
  const war = ensureHaoliyou(state);
  if (!region || !war) return null;
  return {
    region,
    definition: HAOLIYOU_ISLAND,
    ownerCountryId: region.countryId,
    war,
    companies: islandCompanies(state),
    nextWarTick: war.nextWarTick,
    support: war.support,
  };
}
