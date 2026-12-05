/**
 * 董事会与重大事项审批。
 * ------------------------------------------------------------------
 * 每位董事拥有独立的能力、风险偏好和利益倾向。重大投资不是简单的
 * 一条“信心值”判断：财务董事、技术董事、运营董事可能投出不同票。
 * 玩家可以选择自行决定、听取顾问建议或提交董事会表决。
 */
import { BOARD_APPROVAL_MODES, BOARD_ROLES } from '../data/economy.js';
import { familyNamePool, givenNamePool } from '../data/names.js';
import { RNG } from '../core/rng.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import { ruleEnabled } from '../data/settings.js';
import { pushEvent } from './events.js';

const DIRECTOR_COUNT = 6;

function directorName(rng, countryId, used) {
  const given = rng.pick(givenNamePool(countryId));
  const family = rng.pick(familyNamePool(countryId));
  let name = `${given}·${family}`;
  let suffix = 1;
  while (used.has(name)) {
    suffix += 1;
    name = `${given}·${family}${suffix}`;
  }
  used.add(name);
  return name;
}

function interestForRole(role) {
  if (role.id === 'finance') return 'prudence';
  if (role.id === 'technology') return 'growth';
  if (role.id === 'operations') return 'efficiency';
  if (role.id === 'hr') return 'stability';
  if (role.id === 'investment') return 'growth';
  return 'control';
}

export function ensureBoards(state) {
  const group = state.world.groups[state.player?.groupId];
  if (!group) return;
  state.player.board = state.player.board ?? { confidence: 62, members: DIRECTOR_COUNT, lastDividend: 0 };
  const board = state.player.board;
  if (!Array.isArray(board.directors) || board.directors.length === 0) {
    const rng = new RNG(`${state.config.basic.seed}:board:${group.countryId}:${group.id}`);
    const used = new Set();
    board.directors = BOARD_ROLES.slice(0, DIRECTOR_COUNT).map((role, index) => {
      const base = 42 + (group.managementQuality ?? 60) * 0.3 + rng.range(-11, 15);
      return {
        id: `director-${index + 1}`,
        name: directorName(rng, group.countryId, used),
        roleId: role.id,
        roleName: role.name,
        ability: Math.round(clamp(base + rng.range(-6, 8), 22, 96)),
        management: Math.round(clamp(base + rng.range(-10, 6), 18, 94)),
        riskTolerance: Math.round(clamp(25 + rng.range(0, 55), 8, 96)),
        loyalty: Math.round(clamp(52 + rng.range(-12, 30), 20, 99)),
        alignment: Math.round(clamp(45 + rng.range(-15, 26), 15, 98)),
        interest: interestForRole(role),
        appointedYear: state.clock.year - rng.int(1, 14),
      };
    });
  }
  board.mode = BOARD_APPROVAL_MODES.some((mode) => mode.id === board.mode) ? board.mode : 'advisor';
  board.motions = Array.isArray(board.motions) ? board.motions : [];
  board.confidence = board.confidence ?? 62;
  board.members = board.directors.length;
  board.lastReviewTick = board.lastReviewTick ?? 0;

  // 重要企业拥有自己的小型董事会；第一阶段只作为治理结构与展示，
  // 具体公司事项仍由集团控制权持有者决策。
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active') continue;
    if ((company.assets ?? 0) < 18) continue;
    if (!company.board) {
      const rng = new RNG(`${state.config.basic.seed}:company-board:${company.id}`);
      const used = new Set();
      company.board = {
        confidence: Math.round(clamp(58 + rng.range(-10, 15), 25, 92)),
        directors: BOARD_ROLES.slice(0, 3).map((role, index) => ({
          id: `${company.id}-director-${index + 1}`,
          name: directorName(rng, company.countryId, used),
          roleName: role.name,
          ability: Math.round(clamp(44 + rng.range(-10, 30), 20, 96)),
          riskTolerance: Math.round(clamp(25 + rng.range(0, 55), 10, 95)),
          loyalty: Math.round(clamp(45 + rng.range(-10, 25), 15, 99)),
        })),
        lastReviewTick: 0,
      };
    }
  }
}

export function boardModeInfo(modeId) {
  return BOARD_APPROVAL_MODES.find((mode) => mode.id === modeId) ?? BOARD_APPROVAL_MODES[2];
}

export function motionThreshold(state, type, group) {
  const valuation = Math.max(1, group.valuation ?? 1);
  const policy = state.player?.automation?.group?.policy;
  const base = {
    acquisition: Math.max(policy?.largeAcquisitionThreshold ?? 22, valuation * 0.06),
    financing: Math.max(12, valuation * 0.05),
    build: Math.max(7, valuation * 0.025),
    expansion: Math.max(4, valuation * 0.018),
    rnd: Math.max(4, valuation * 0.015),
    strategy: 0,
  };
  return base[type] ?? 10;
}

function directorVote(director, motion, group, confidence) {
  const amountRatio = motion.amount / Math.max(1, group.valuation ?? 1);
  const leverage = (group.debt ?? 0) / Math.max(1, group.valuation ?? 1);
  const margin = group.monthly?.margin ?? 0;
  const riskFactor = (director.riskTolerance - 50) / 100;
  const alignment = (director.alignment - 50) / 100;
  const ability = director.ability / 100;
  let score = 0.5 + riskFactor * 0.18 + alignment * 0.12 + ability * 0.08;
  if (motion.type === 'acquisition' || motion.type === 'expansion') {
    score += riskFactor * 0.16 + (margin > 0.08 ? 0.1 : -0.03) - leverage * 0.25;
  }
  if (motion.type === 'financing') {
    score -= leverage * 0.4 + amountRatio * 1.4;
    if (director.interest === 'prudence') score -= 0.1;
  }
  if (motion.type === 'build') {
    score += margin > 0.06 ? 0.08 : -0.05;
    if (director.interest === 'efficiency') score += 0.03;
  }
  if (motion.type === 'rnd') {
    if (director.interest === 'growth') score += 0.2;
    if (director.interest === 'prudence') score -= 0.08;
    score += director.riskTolerance / 500;
  }
  if (motion.type === 'strategy') {
    score += (confidence - 55) / 180;
    if (director.interest === 'growth') score += 0.08;
  }
  if (motion.force || motion.hostile) {
    if (director.interest === 'prudence') score -= 0.18;
    if (director.interest === 'control') score += 0.02;
  }
  score += ((group.managementQuality ?? 60) - 60) / 500;
  score += (statePlayerConfidence(confidence) - 60) / 500;
  score += (director.loyalty - 55) / 600;
  return {
    directorId: director.id,
    directorName: director.name,
    roleName: director.roleName,
    vote: score >= 0.5 ? 'yes' : 'no',
    score: roundTo(clamp(score, 0, 1), 3),
  };
}

function statePlayerConfidence(confidence) {
  return confidence ?? 60;
}

/**
 * 提交一项议案。返回 { approved, votes, message, advice }。
 * 该函数可被玩家行动、自动化规则和 UI 共用。
 */
export function requestBoardApproval(state, motion = {}) {
  const group = state.world.groups[state.player?.groupId];
  if (!group) return { approved: true, votes: [], message: '无董事会，自动通过。', advice: null };
  if (!ruleEnabled(state, 'boardSystem')) {
    return { approved: true, votes: [], message: '本局未开启董事会制度，事项自动通过。', advice: null };
  }
  ensureBoards(state);
  const board = state.player.board;
  const mode = boardModeInfo(board.mode);
  const type = motion.type ?? 'strategy';
  const amount = Number(motion.amount) || 0;
  const threshold = motionThreshold(state, type, group);
  const requiresVote =
    mode.id === 'board' &&
    (motion.force === true || type === 'strategy' || amount >= threshold);
  if (!requiresVote) {
    return {
      approved: true,
      votes: [],
      message: mode.id === 'self' ? '按董事长授权直接通过。' : '在授权额度内直接通过。',
      advice: board.mode === 'advisor' ? '顾问建议：控制负债，保留至少两个月的现金支出。' : null,
    };
  }
  const votes = board.directors.map((director) => directorVote(director, { ...motion, type, amount }, group, board.confidence));
  const yes = votes.filter((vote) => vote.vote === 'yes').length;
  const approved = yes > votes.length / 2;
  const motionRecord = {
    id: `motion-${board.motions.length + 1}-${state.clock.tick}`,
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    type,
    title: motion.label ?? '重大事项',
    amount: roundTo(amount, 2),
    mode: mode.id,
    approved,
    yes,
    no: votes.length - yes,
    votes,
    advice:
      approved
        ? '董事会授权管理层执行，并在下一次例会复核资金安排。'
        : '董事会认为风险或信息不足，要求补充方案后再议。',
  };
  board.motions.unshift(motionRecord);
  if (board.motions.length > 20) board.motions.pop();
  board.lastMotionTick = state.clock.tick;
  board.confidence = roundTo(
    clamp((board.confidence ?? 60) + (approved ? 0.35 : -0.8), 5, 98),
    1,
  );
  state.world.stats.boardMotions = (state.world.stats.boardMotions ?? 0) + 1;
  if (!approved || type === 'acquisition') {
    pushEvent(state, {
      type: 'board',
      severity: approved ? 'neutral' : 'warning',
      headline: `${group.name}董事会${approved ? '通过' : '否决'}「${motion.label ?? '重大事项'}」`,
      body: `表决结果 ${yes}:${votes.length - yes}。${motionRecord.advice}`,
      tags: ['董事会', approved ? '通过' : '否决'],
      groupIds: [group.id],
      countryIds: [group.countryId],
    });
  }
  return {
    approved,
    votes,
    yes,
    no: votes.length - yes,
    message: approved ? '董事会批准了该事项。' : '董事会否决了该事项。',
    advice: motionRecord.advice,
    motion: motionRecord,
  };
}

export function actionSetBoardMode(state, modeId) {
  if (!state.player?.board) return { ok: false, message: '董事会尚未初始化。' };
  if (!BOARD_APPROVAL_MODES.some((mode) => mode.id === modeId)) {
    return { ok: false, message: '无效的董事会授权模式。' };
  }
  state.player.board.mode = modeId;
  return {
    ok: true,
    message: `董事会授权模式已切换为「${boardModeInfo(modeId).name}」。`,
  };
}

export function directorCandidates(state, roleId, count = 3) {
  const group = state.world.groups[state.player?.groupId];
  const role = BOARD_ROLES.find((item) => item.id === roleId) ?? BOARD_ROLES[0];
  if (!group) return [];
  const rng = new RNG(`${state.config.basic.seed}:director-candidates:${role.id}:${state.clock.tick}`);
  const used = new Set((state.player.board?.directors ?? []).map((director) => director.name));
  return Array.from({ length: count }, (_, index) => {
    const base = 45 + (group.managementQuality ?? 60) * 0.24 + rng.range(-9, 18);
    return {
      id: `candidate-${role.id}-${state.clock.tick}-${index + 1}`,
      name: directorName(rng, group.countryId, used),
      roleId: role.id,
      roleName: role.name,
      ability: Math.round(clamp(base + rng.range(-5, 10), 30, 96)),
      management: Math.round(clamp(base + rng.range(-9, 6), 25, 94)),
      riskTolerance: Math.round(clamp(24 + rng.range(0, 58), 8, 96)),
      loyalty: Math.round(clamp(48 + rng.range(-8, 35), 25, 99)),
      alignment: Math.round(clamp(46 + rng.range(-12, 28), 12, 98)),
      interest: interestForRole(role),
      signingBonus: roundTo(0.7 + base / 90 + rng.range(0, 0.6), 2),
      salary: roundTo(0.035 + base / 1500, 3),
      appointedYear: state.clock.year,
      candidate: true,
    };
  });
}

export function actionHireDirector(state, { roleId, candidateId }) {
  ensureBoards(state);
  const group = state.world.groups[state.player?.groupId];
  const board = state.player?.board;
  if (!group || !board) return { ok: false, message: '董事会尚未初始化。' };
  if (!ruleEnabled(state, 'boardSystem')) return { ok: false, message: '本局未开启董事会制度。' };
  const role = BOARD_ROLES.find((item) => item.id === roleId);
  if (!role) return { ok: false, message: '无效的董事职位。' };
  const candidates = directorCandidates(state, roleId, 3);
  const candidate = candidates.find((item) => item.id === candidateId) ?? candidates[0];
  if (!candidate) return { ok: false, message: '没有合适的董事候选人。' };
  if (candidate.signingBonus > (group.cash ?? 0)) {
    return { ok: false, message: `现金不足：任命需要 ${formatMoney(candidate.signingBonus)} 签约金。` };
  }
  const existingIndex = board.directors.findIndex((director) => director.roleId === roleId);
  const replaced = existingIndex >= 0 ? board.directors[existingIndex] : null;
  group.cash = roundTo((group.cash ?? 0) - candidate.signingBonus, 2);
  const director = {
    ...candidate,
    id: `director-${roleId}-${state.clock.tick}-${board.directors.length + 1}`,
    appointedYear: state.clock.year,
  };
  delete director.candidate;
  delete director.signingBonus;
  delete director.salary;
  if (existingIndex >= 0) board.directors.splice(existingIndex, 1, director);
  else board.directors.push(director);
  board.members = board.directors.length;
  board.confidence = roundTo(clamp((board.confidence ?? 60) + (candidate.ability > 65 ? 1.2 : 0.3), 5, 98), 1);
  const label = replaced ? `更换${role.name}` : `任命${role.name}`;
  pushEvent(state, {
    type: 'board',
    severity: 'neutral',
    headline: `${group.name}${label}`,
    body: `${candidate.name} 加入董事会，能力 ${candidate.ability}、管理 ${candidate.management}、风险偏好 ${candidate.riskTolerance}。${replaced ? `前任 ${replaced.name} 卸任。` : '董事会恢复完整席位。'}`,
    tags: ['董事会', label],
    groupIds: [group.id],
    countryIds: [group.countryId],
  });
  return { ok: true, message: `${label}：${candidate.name}，签约金 ${formatMoney(candidate.signingBonus)}。`, director, replaced };
}

export function actionDismissDirector(state, { directorId }) {
  ensureBoards(state);
  const board = state.player?.board;
  const group = state.world.groups[state.player?.groupId];
  if (!board || !group) return { ok: false, message: '董事会尚未初始化。' };
  const index = board.directors.findIndex((director) => director.id === directorId);
  if (index < 0) return { ok: false, message: '找不到这位董事。' };
  const [director] = board.directors.splice(index, 1);
  board.members = board.directors.length;
  board.confidence = roundTo(clamp((board.confidence ?? 60) - 2.4, 5, 98), 1);
  pushEvent(state, {
    type: 'board',
    severity: 'warning',
    headline: `${group.name}解聘${director.roleName}`,
    body: `${director.name} 离开董事会。治理连续性受到影响，董事会信心下降。`,
    tags: ['董事会', '解聘'],
    groupIds: [group.id],
    countryIds: [group.countryId],
  });
  return { ok: true, message: `已解聘 ${director.name}（${director.roleName}）。` };
}

export function boardOverview(state) {
  ensureBoards(state);
  const board = state.player?.board;
  if (!board) return null;
  return {
    ...board,
    mode: boardModeInfo(board.mode),
    directors: board.directors ?? [],
    motions: board.motions ?? [],
  };
}
