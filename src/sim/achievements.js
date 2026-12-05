/**
 * 成就系统。
 * ------------------------------------------------------------------
 * 成就是不可逆的时代记录，与可重置的目标不同。它为后续阶段的
 * 家族声望、博物馆与传承系统提供统一数据源。
 */
import { DAYS_PER_YEAR } from '../core/date.js';
import { roundTo } from '../core/format.js';

export const ACHIEVEMENT_DEFINITIONS = Object.freeze([
  {
    id: 'first-capital',
    name: '第一桶金',
    description: '集团净值达到 100M¤。',
    icon: 'sparkle',
    check: (state, group) => group.valuation >= 100,
  },
  {
    id: 'billion-club',
    name: '十亿俱乐部',
    description: '集团净值达到 1B¤。',
    icon: 'vault',
    check: (state, group) => group.valuation >= 1000,
  },
  {
    id: 'first-deal',
    name: '第一笔并购',
    description: '完成第一次外部企业收购。',
    icon: 'merge',
    check: (state) => (state.world.stats.playerAcquisitions ?? 0) >= 1,
  },
  {
    id: 'serial-acquirer',
    name: '并购机器',
    description: '完成 5 次外部收购。',
    icon: 'nodes',
    check: (state) => (state.world.stats.playerAcquisitions ?? 0) >= 5,
  },
  {
    id: 'three-countries',
    name: '跨越三境',
    description: '集团业务进入 3 个国家。',
    icon: 'globe',
    check: (state, group) => {
      const countries = new Set();
      for (const companyId of group.companyIds) {
        const company = state.world.companies[companyId];
        if (!company || company.status !== 'active') continue;
        for (const id of company.footprint ?? [company.countryId]) countries.add(id);
      }
      return countries.size >= 3;
    },
  },
  {
    id: 'regional-leader',
    name: '一地之望',
    description: '成为至少 1 个区域影响力第一的集团。',
    icon: 'target',
    check: (state) => {
      for (const region of Object.values(state.world.regions)) {
        const ranked = Object.entries(region.influenceShare ?? {}).sort((a, b) => b[1] - a[1]);
        if (ranked[0]?.[0] === state.player?.groupId) return true;
      }
      return false;
    },
  },
  {
    id: 'industrialist',
    name: '多元产业',
    description: '旗下同时经营 4 个不同产业。',
    icon: 'gear',
    check: (state, group) => {
      const industries = new Set();
      for (const companyId of group.companyIds) {
        const company = state.world.companies[companyId];
        if (company?.status === 'active') industries.add(company.industryId);
      }
      return industries.size >= 4;
    },
  },
  {
    id: 'second-generation',
    name: '薪火相传',
    description: '经历一次家族世代交接。',
    icon: 'family',
    check: (state) => (state.player?.generation ?? 1) >= 2,
  },
  {
    id: 'cyclone-survivor',
    name: '穿越周期',
    description: '带领集团经营至少 10 年，并保持正净值。',
    icon: 'storm',
    check: (state, group) => state.clock.tick / DAYS_PER_YEAR >= 10 && group.valuation > 0,
  },
  {
    id: 'cash-machine',
    name: '现金机器',
    description: '集团年化经营利润达到 100M¤。',
    icon: 'bank',
    check: (state, group) => (group.ttm?.profit ?? 0) >= 100,
  },
  {
    id: 'corn-king',
    name: '玉米之王',
    description: '成为全球农业与食品加工领域估值最高的集团。',
    icon: 'leaf',
    check: (state, group) => industryValue(state, group, ['agriculture', 'food']) >= 180 && isIndustryLeader(state, group, ['agriculture', 'food']),
  },
  {
    id: 'financial-crocodile',
    name: '金融巨鳄',
    description: '金融业务与金融资产合计达到 1,500M¤，并进入全球金融集团前三。',
    icon: 'vault',
    check: (state, group) => {
      const holdings = (state.player.holdings?.equity ?? []).reduce((total, item) => total + (item.currentValue ?? item.value ?? 0), 0)
        + (state.player.holdings?.bonds ?? []).reduce((total, item) => total + (item.currentValue ?? item.value ?? 0), 0)
        + (state.player.holdings?.realEstate ?? []).reduce((total, item) => total + (item.value ?? 0), 0);
      return industryValue(state, group, ['finance']) + holdings >= 1500 && industryRank(state, group, ['finance']) <= 3;
    },
  },
  {
    id: 'industrial-overlord',
    name: '工业霸主',
    description: '在至少三个工业产业中进入全球前二。',
    icon: 'gear',
    check: (state, group) => ['manufacturing', 'energy', 'automotive', 'chemicals', 'mining'].filter((industryId) => industryRank(state, group, [industryId]) <= 2).length >= 3,
  },
  {
    id: 'commercial-colonizer',
    name: '商业殖民者',
    description: '在七个国家都拥有活跃子公司或市场业务。',
    icon: 'globe',
    check: (state, group) => {
      const countries = new Set();
      for (const companyId of group.companyIds ?? []) {
        const company = state.world.companies[companyId];
        if (!company || company.status !== 'active') continue;
        countries.add(company.countryId);
        for (const id of company.footprint ?? []) countries.add(id);
      }
      return countries.size >= 7;
    },
  },
  {
    id: 'world-richest',
    name: '世界首富',
    description: '集团估值成为全球第一。',
    icon: 'crown',
    check: (state, group) => {
      const richest = Object.values(state.world.groups ?? {}).filter((item) => item.status !== 'bankrupt').sort((a, b) => (b.valuation ?? 0) - (a.valuation ?? 0))[0];
      return richest?.id === group.id;
    },
  },
  {
    id: 'century-family',
    name: '百年家族',
    description: '家族集团持续经营 100 年。',
    icon: 'family',
    check: (state, group) => state.clock.tick / DAYS_PER_YEAR >= 100 && (group.valuation ?? 0) > 0,
  },
]);

function industryValue(state, group, industryIds) {
  return (group.companyIds ?? []).reduce((total, companyId) => {
    const company = state.world.companies[companyId];
    if (!company || company.status !== 'active' || !industryIds.includes(company.industryId)) return total;
    return total + (company.valuation ?? 0);
  }, 0);
}

function industryRank(state, group, industryIds) {
  const values = Object.values(state.world.groups ?? {})
    .filter((item) => item.status !== 'bankrupt')
    .map((item) => ({ id: item.id, value: industryValue(state, item, industryIds) }))
    .sort((a, b) => b.value - a.value);
  const index = values.findIndex((item) => item.id === group.id);
  return index >= 0 ? index + 1 : 999;
}

function isIndustryLeader(state, group, industryIds) {
  return industryRank(state, group, industryIds) === 1;
}

export function playerAchievements(state) {
  if (!state.player.achievements) state.player.achievements = {};
  return state.player.achievements;
}

/**
 * 检查并解锁成就。返回本次新解锁的成就定义列表。
 */
export function updateAchievements(state) {
  const group = state.world.groups[state.player?.groupId];
  if (!group) return [];
  const unlocked = playerAchievements(state);
  const newlyUnlocked = [];
  for (const definition of ACHIEVEMENT_DEFINITIONS) {
    if (unlocked[definition.id]) continue;
    let matched = false;
    try {
      matched = definition.check(state, group);
    } catch {
      matched = false;
    }
    if (matched) {
      unlocked[definition.id] = {
        unlockedTick: state.clock.tick,
        unlockedYear: state.clock.year,
      };
      newlyUnlocked.push(definition);
    }
  }
  return newlyUnlocked;
}

export function achievementSummary(state) {
  const unlocked = playerAchievements(state);
  const items = ACHIEVEMENT_DEFINITIONS.map((definition) => ({
    ...definition,
    unlocked: Boolean(unlocked[definition.id]),
    unlockedAt: unlocked[definition.id] ?? null,
  }));
  const unlockedCount = items.filter((item) => item.unlocked).length;
  return {
    items,
    unlockedCount,
    total: items.length,
    completion: roundTo(unlockedCount / items.length, 3),
  };
}
