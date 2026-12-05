/**
 * 家族与传承。
 * ------------------------------------------------------------------
 * 只在开启「家族世代传承」时触发年龄、健康与继承事件。
 * 关闭时，家族面板仍可作为叙事资料展示，但不会因衰老改变控制权，
 * 保证核心经营系统不受影响。
 */
import { ruleEnabled } from '../data/settings.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export function ensureFamily(state) {
  if (!state.player) return null;
  const family = state.player.family;
  if (!family) return null;
  family.members = Array.isArray(family.members) ? family.members : [];
  family.history = Array.isArray(family.history) ? family.history : [];
  family.successionCount = family.successionCount ?? 0;
  family.assets = family.assets ?? 0;
  family.successionRule = family.successionRule ?? 'merit';
  for (const member of family.members) {
    member.skills = member.skills ?? {
      finance: member.ability,
      management: member.ability,
      technology: member.ability,
      commerce: member.ability,
      diplomacy: member.ability,
    };
    member.training = member.training ?? { finance: 0, management: 0, technology: 0, commerce: 0, diplomacy: 0 };
    member.lastTrainedYear = member.lastTrainedYear ?? null;
  }
  if (!family.heirId) {
    const candidate = chooseHeir(family.members, state.player.chairmanId);
    family.heirId = candidate?.id ?? null;
  }
  return family;
}

function chooseHeir(members, currentChairmanId, preferredId = null) {
  const eligible = members.filter((member) => member.alive && member.id !== currentChairmanId && member.age >= 18);
  const preferred = eligible.find((member) => member.id === preferredId);
  if (preferred) return preferred;
  return eligible.sort((a, b) => heirScore(b) - heirScore(a))[0];
}

function heirScore(member) {
  const skills = member.skills ?? {};
  const skillAverage = (skills.finance + skills.management + skills.technology + skills.commerce + skills.diplomacy) / 5;
  return (member.ability ?? 50) * 0.55 + skillAverage * 0.45 + (member.loyalty ?? 50) * 0.2 + (member.ambition ?? 50) * 0.08;
}

export function setFamilyHeir(state, memberId) {
  const family = ensureFamily(state);
  if (!family || !ruleEnabled(state, 'familySuccession')) return { ok: false, message: '本局未开启家族传承。' };
  const member = family.members.find((item) => item.id === memberId);
  if (!member || !member.alive || member.id === state.player.chairmanId) return { ok: false, message: '这个人不能成为继承人。' };
  family.heirId = member.id;
  member.isHeir = true;
  for (const other of family.members) if (other.id !== member.id) other.isHeir = false;
  family.history.push({ year: state.clock.year, type: 'heir', text: `指定${member.name}为继承人。` });
  pushEvent(state, {
    type: 'family', severity: 'info', headline: `${member.name}被指定为家族继承人`,
    body: '家族继承顺序已经改变。继承人现有的能力组合，将在未来几十年影响集团的管理、交易与风险偏好。',
    tags: ['家族', '继承'], groupIds: [state.player.groupId],
  });
  return { ok: true, message: `${member.name}现在是第一顺位继承人。` };
}

export function trainFamilyMember(state, memberId, skillId = 'management') {
  const family = ensureFamily(state);
  if (!family || !ruleEnabled(state, 'familySuccession')) return { ok: false, message: '本局未开启家族传承。' };
  const member = family.members.find((item) => item.id === memberId);
  const skills = ['finance', 'management', 'technology', 'commerce', 'diplomacy'];
  if (!member || !member.alive || !skills.includes(skillId)) return { ok: false, message: '无法培养这名成员。' };
  if (member.lastTrainedYear === state.clock.year) return { ok: false, message: '今年已经培养过这名成员，给他一点时间。' };
  const group = state.world.groups[state.player.groupId];
  const cost = 1.2 + Math.max(0, (member.skills?.[skillId] ?? 50) - 50) * 0.02;
  if (!group || group.cash < cost) return { ok: false, message: `培养需要 ${cost.toFixed(1)}M¤，现金不足。` };
  group.cash = Math.round((group.cash - cost) * 100) / 100;
  member.skills = member.skills ?? {};
  member.skills[skillId] = clamp((member.skills[skillId] ?? 50) + 3, 10, 99);
  member.ability = clamp((member.ability ?? 50) + 1, 10, 99);
  member.training = member.training ?? {};
  member.training[skillId] = (member.training[skillId] ?? 0) + 1;
  member.lastTrainedYear = state.clock.year;
  family.history.push({ year: state.clock.year, type: 'training', text: `投入${cost.toFixed(1)}M¤培养${member.name}的${skillLabel(skillId)}能力。` });
  return { ok: true, message: `${member.name}的${skillLabel(skillId)}能力提升 3 点。`, cost };
}

function skillLabel(skillId) {
  return { finance: '金融', management: '管理', technology: '技术', commerce: '商业', diplomacy: '外交' }[skillId] ?? skillId;
}

function makeFamilyEvent(state, severity, headline, body, tags) {
  pushEvent(state, {
    type: 'family',
    severity,
    headline,
    body,
    tags,
    groupIds: [state.player?.groupId].filter(Boolean),
  });
}

/**
 * 每年 1 月执行。返回本年家族事件摘要。
 */
export function runFamilyYear(state, rng) {
  if (!state.player?.family || !ruleEnabled(state, 'familySuccession')) return [];
  const family = ensureFamily(state);
  const group = state.world.groups[state.player.groupId];
  if (!group || !family) return [];
  const members = family.members;
  const outcomes = [];
  family.assets = Math.round((family.assets * 1.012 + (group.valuation ?? 0) * 0.0015) * 100) / 100;
  for (const member of members) {
    if (!member.alive) continue;
    member.age += 1;
    if (member.age <= 40) {
      const skillKeys = Object.keys(member.skills ?? {});
      const skill = skillKeys[Math.floor(rng.next() * skillKeys.length)];
      if (skill) member.skills[skill] = clamp((member.skills[skill] ?? 50) + (rng.bool(0.35) ? 1 : 0), 10, 99);
      if (member.age >= 18 && member.age <= 28) member.ability = clamp((member.ability ?? 50) + (rng.bool(0.25) ? 1 : 0), 10, 99);
    }
    if (member.age >= 18 && member.role === '家族成员') {
      member.role = rng.bool(0.35) ? '执行董事' : '家族理事';
      outcomes.push(`${member.name}进入家族理事会。`);
    }
  }
  const chairman = members.find((member) => member.id === state.player.chairmanId) ?? members[0];
  if (!chairman?.alive) return outcomes;
  if (chairman.age >= 64) {
    const deathChance = clamp(0.008 + (chairman.age - 64) * 0.015, 0.008, 0.24);
    if (rng.next() < deathChance) {
      chairman.alive = false;
      chairman.diedYear = state.clock.year;
      const heir = chooseHeir(members, chairman.id, family.heirId);
      if (heir) {
        heir.isChairman = true;
        heir.isHeir = false;
        heir.role = '董事长';
        family.successionRule = family.successionRule ?? 'merit';
        state.player.chairmanId = heir.id;
        state.player.generation += 1;
        family.successionCount += 1;
        state.player.prestige = clamp(state.player.prestige + rng.range(2, 9) + (heir.skills?.diplomacy ?? 50) * 0.03, 0, 100);
        family.assets = Math.round((family.assets + (group.valuation ?? 0) * 0.01) * 100) / 100;
        family.heirId = chooseHeir(members, heir.id)?.id ?? null;
        group.ceo = heir.name;
        group.managementQuality = Math.round(
          clamp((group.managementQuality ?? 60) * 0.35 + (heir.skills?.management ?? heir.ability) * 0.5 + heir.ability * 0.15, 25, 97),
        );
        group.cooperation = clamp((group.cooperation ?? 0.5) + ((heir.skills?.diplomacy ?? 50) - 50) * 0.002, 0.2, 0.9);
        group.history.push({
          tick: state.clock.tick,
          type: 'succession',
          summary: `${heir.name}接任董事长`,
        });
        state.player.family.history.push({
          year: state.clock.year,
          type: 'succession',
          text: `${chairman.name}去世，${heir.name}接任集团董事长。`,
        });
        makeFamilyEvent(
          state,
          'neutral',
          `${heir.name}接任${group.name}董事长`,
          `家族第二代/第三代完成权力交接。新任董事长的能力评分为 ${heir.ability}，忠诚度 ${heir.loyalty}。董事会将在未来数月重新评估集团战略。`,
          ['家族传承', '继承'],
        );
        if (ruleEnabled(state, 'boardSystem')) {
          state.player.board.confidence = clamp((state.player.board.confidence ?? 60) - 4, 0, 100);
        }
        outcomes.push(`${heir.name}成为新任董事长。`);
      } else {
        group.ceo = '职业经理人委员会';
        makeFamilyEvent(
          state,
          'warning',
          `${group.name}暂时由职业经理人接管`,
          '家族中暂无达到继承条件的成员。董事会成立临时管理委员会，家族需要尽快培养下一代。',
          ['家族传承', '治理'],
        );
        outcomes.push('暂无合格继承人，职业经理人接管经营。');
      }
    }
  }
  // 家族成员偶尔出现个人事件，增加叙事但不改变核心经营规则。
  if (rng.bool(0.08) && members.length > 1) {
    const member = rng.pick(members.filter((item) => item.alive && !item.isChairman));
    if (member) {
      member.ability = clamp(member.ability + rng.int(-2, 3), 10, 99);
      makeFamilyEvent(
        state,
        'info',
        `${member.name}在家族理事会中提出新主张`,
        `家族成员的能力与影响力正在变化。${member.name}目前担任${member.role}，其主张可能影响下一阶段的资本配置。`,
        ['家族', '理事会'],
      );
      outcomes.push(`${member.name}活跃于家族事务。`);
    }
  }
  return outcomes;
}

export function familySummary(state) {
  const family = ensureFamily(state);
  const members = family?.members ?? [];
  const chairman = members.find((member) => member.id === state.player?.chairmanId);
  return {
    members,
    chairman,
    generation: state.player?.generation ?? 1,
    prestige: state.player?.prestige ?? 50,
    assets: family?.assets ?? 0,
    heirId: family?.heirId ?? null,
    successionRule: family?.successionRule ?? 'merit',
    alive: members.filter((member) => member.alive).length,
    nextCandidate: chooseHeir(members, chairman?.id, family?.heirId),
  };
}

export const FAMILY_SKILLS = Object.freeze([
  { id: 'finance', label: '金融' },
  { id: 'management', label: '管理' },
  { id: 'technology', label: '技术' },
  { id: 'commerce', label: '商业' },
  { id: 'diplomacy', label: '外交' },
]);

export function averageFamilyAbility(state) {
  const members = state.player?.family?.members ?? [];
  if (!members.length) return 50;
  return roundTo(
    members.filter((member) => member.alive).reduce((total, member) => total + member.ability, 0) /
      Math.max(1, members.filter((member) => member.alive).length),
    1,
  );
}
