/**
 * 玩家行动接口。
 * ------------------------------------------------------------------
 * 所有会改变世界状态的玩家操作都集中在这里，UI 只负责收集参数和
 * 展示结果。每个函数返回 { ok, message, ... }，不直接操作 DOM。
 *
 * 设计约束：
 * - 先校验再结算，失败绝不部分扣款。
 * - 重大投资受现金与董事会信心约束。
 * - 行动必须留下新闻、历史或财务记录，避免世界“无感”。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { getRegionsOfCountry } from '../data/regions.js';
import { ruleEnabled } from '../data/settings.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import { RNG } from '../core/rng.js';
import {
  estimateNewCompanyBaseCost,
  isCompanyNameAvailable,
  startMarketExpansionProject,
  startNewCompanyProject,
} from './projects.js';
import { addRegionalInfluence, updateInfluenceMonth } from './influence.js';
import { updatePlayerObjectives } from './finance.js';
import { pushEvent } from './events.js';
import {
  borrowingCapacity,
  issueLoan,
  repayDebt,
  quoteLoan,
} from './banking.js';
import {
  companyFairValue,
  ownershipOf,
  setFullOwnership,
  transferControl,
  transferMinorityStake,
} from './equity.js';
import { initializeCompanyInstitutions } from './institutions.js';
import { buyBond, sellBond } from './bonds.js';
import { requestBoardApproval, actionSetBoardMode as setBoardMode } from './board.js';
import { memorySellPremium, recordCooperation, recordMarketEntry, recordPlayerAggression } from './memory.js';
import {
  buildRegionalHeadquarters,
  hireExecutive,
  upgradeManagementSystem,
} from './management.js';
import { fireManager, hireManager } from './managers.js';
import { hireEmployees, layoffEmployees, trainEmployees } from './labor.js';
import {
  createLicenseAgreement,
  createSupplyContract,
  licensePartnerCandidates,
  supplyPartnerCandidates,
} from './relations.js';
import {
  openPosition,
  closePosition,
  summarizePosition,
  FUTURES_CONTRACTS,
} from './futures.js';

function success(message, extra = {}) {
  return { ok: true, message, ...extra };
}

function failure(message) {
  return { ok: false, message };
}

export function getPlayerGroup(state) {
  return state.world.groups[state.player?.groupId] ?? null;
}

function playerCompanies(state) {
  const group = getPlayerGroup(state);
  if (!group) return [];
  return group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company && company.status === 'active');
}

function checkPlayable(state) {
  if (state.clock.ended) return '本局游戏已经结束。';
  const group = getPlayerGroup(state);
  if (!group) return '找不到玩家集团。';
  if (group.status !== 'active') return '集团已停止运营。';
  return null;
}

function boardAllows(state, amount, type = 'build', label = '重大资本开支') {
  if (!ruleEnabled(state, 'boardSystem')) return true;
  const confidence = state.player?.board?.confidence ?? 62;
  if (amount > 3 && confidence < 12) return false;
  const approval = requestBoardApproval(state, { type, amount, label });
  return approval.approved;
}

function recordAction(state, group, action) {
  state.player.actions.unshift({
    id: `action-${state.clock.tick}-${state.player.actions.length + 1}`,
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    ...action,
  });
  if (state.player.actions.length > 80) state.player.actions.pop();
  group.history.push({
    tick: state.clock.tick,
    type: action.type,
    summary: action.label,
  });
  if (group.history.length > 80) group.history.shift();
}

function refreshAfterAction(state) {
  updateInfluenceMonth(state);
  updatePlayerObjectives(state);
}

/* ────────────────────────────── 新建企业 ────────────────────────────── */

export function newCompanyEstimate(state, payload) {
  const cost = estimateNewCompanyBaseCost(state, payload);
  if (cost == null) return null;
  return { cost, ...payload };
}

export function actionBuildCompany(state, payload) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const { countryId, regionId, industryId, scale = 'standard' } = payload;
  const country = COUNTRY_BY_ID[countryId];
  const region = state.world.regions[regionId];
  const industry = INDUSTRY_BY_ID[industryId];
  if (!country || !region || !industry || (!region.contested && region.countryId !== countryId)) {
    return failure('请选择有效的国家、区域与产业。');
  }
  const baseCost = estimateNewCompanyBaseCost(state, { countryId, regionId, industryId, scale });
  if (baseCost == null) return failure('无法估算项目成本。');
  const partner = payload.partnerGroupId ? state.world.groups[payload.partnerGroupId] : null;
  const coInvestorShare = partner ? clamp(Number(payload.partnerShare ?? 0.49), 0.1, 0.49) : 0;
  const playerShare = 1 - coInvestorShare;
  const playerCost = roundTo(baseCost * playerShare, 2);
  const partnerCost = roundTo(baseCost * coInvestorShare, 2);
  if (playerCost > group.cash) {
    return failure(`现金不足：你的出资份额为 ${formatMoney(playerCost)}，当前现金 ${formatMoney(group.cash)}。`);
  }
  if (partner && partner.status !== 'active') return failure('合资伙伴不在经营状态。');
  if (partner && partner.isPlayer) return failure('合资伙伴不能是玩家集团本身。');
  if (partner && partnerCost > (partner.cash ?? 0)) return failure('合资伙伴现金不足以支付其出资份额。');
  if (!boardAllows(state, playerCost, 'build', `在${country.name}新建${industry.name}企业`)) {
    return failure('董事会否决了这项资本开支。请改善利润、降低负债或调整授权模式。');
  }
  const name = payload.name?.trim() || null;
  if (name && !isCompanyNameAvailable(state, name)) return failure('这个公司名称已被占用。');
  group.cash = roundTo(group.cash - playerCost, 2);
  if (partner) {
    partner.cash = roundTo(partner.cash - partnerCost, 2);
    group.relations[partner.id] = clamp((group.relations[partner.id] ?? 0) + 8, -100, 100);
    partner.relations[group.id] = clamp((partner.relations[group.id] ?? 0) + 8, -100, 100);
  }
  const duration = scale === 'flagship' ? 4 : scale === 'small' ? 2 : 3;
  const project = startNewCompanyProject(
    state,
    group,
    {
      countryId,
      regionId,
      industryId,
      segment: payload.segment ?? null,
      investment: roundTo(baseCost * 0.95, 2),
      name,
      coInvestorGroupId: partner?.id ?? null,
      coInvestorShare,
    },
    duration,
  );
  recordAction(state, group, {
    type: 'build',
    label: partner ? `与${partner.name}合资筹建${industry.name}企业` : `在${country.name}·${region.name}筹建${industry.name}子公司`,
    detail: partner ? `总投资 ${formatMoney(baseCost)}，你出资 ${formatMoney(playerCost)}，伙伴出资 ${formatMoney(partnerCost)}。` : `投资 ${formatMoney(baseCost)}，建设期 ${duration} 个月。`,
  });
  refreshAfterAction(state);
  return success(
    partner
      ? `合资项目已立项：你持股 ${(playerShare * 100).toFixed(0)}%，${partner.name}持股 ${(coInvestorShare * 100).toFixed(0)}%，预计 ${duration} 个月后运营。`
      : `${industry.name}项目已立项，预计 ${duration} 个月后投入运营。`,
    { project, cost: playerCost, partner },
  );
}

/* ────────────────────────────── 市场扩张 ────────────────────────────── */

export function actionExpandMarket(state, { companyId, countryId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'internationalTrade')) return failure('本局未开启国际贸易机制，无法进入海外市场。');
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  const country = COUNTRY_BY_ID[countryId];
  if (!company || company.groupId !== group.id || company.status !== 'active') {
    return failure('只能为自己旗下正常经营的企业拓展市场。');
  }
  if (!country) return failure('目标国家无效。');
  if (company.countryId === countryId) return failure('企业已在本国经营。');
  if (company.footprint.includes(countryId)) return failure('该企业已经进入这个市场。');
  if ((company.footprint?.length ?? 1) >= 8) return failure('销售网络已经过于分散，先整合现有市场。');
  const cost = roundTo(1.3 + company.assets * 0.012 + company.capacity * 0.035, 1);
  if (cost > group.cash) return failure(`市场进入需要 ${formatMoney(cost)}，现金不足。`);
  if (!boardAllows(state, cost, 'expansion', `推动${company.name}进入${country.name}`)) {
    return failure('董事会认为当前不宜推进海外扩张。');
  }
  group.cash = roundTo(group.cash - cost, 2);
  const project = startMarketExpansionProject(
    state,
    group,
    { companyId, countryId, cost },
    2,
  );
  recordAction(state, group, {
    type: 'expand',
    label: `推动${company.name}进入${country.name}`,
    detail: `前期网络与合规投入 ${formatMoney(cost)}。`,
  });
  recordMarketEntry(state, group.id, {
    countryId,
    industryId: company.industryId,
    target: company.name,
    text: `${group.name}开始把${company.name}推进${country.name}市场。`,
  });
  refreshAfterAction(state);
  return success(`销售网络筹建中，预计 2 个月后进入${country.name}。`, { project, cost });
}

/* ────────────────────────────── 研发升级 ────────────────────────────── */

export function actionInvestRnd(state, { companyId, amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.groupId !== group.id || company.status !== 'active') {
    return failure('只能投资自己旗下的企业。');
  }
  const numericAmount = roundTo(Number(amount), 1);
  if (!Number.isFinite(numericAmount) || numericAmount < 0.5) return failure('研发投入至少为 0.5M¤。');
  if (numericAmount > group.cash) return failure('现金不足。');
  if (company.technology >= 98) return failure('该企业的技术已接近当前上限。');
  group.cash = roundTo(group.cash - numericAmount, 2);
  const diminishing = clamp((100 - company.technology) / 70, 0.18, 1.1);
  const gain = clamp(Math.sqrt(numericAmount) * 1.32 * diminishing, 0.4, 5.4);
  company.technology = roundTo(clamp(company.technology + gain, 0, 99), 1);
  company.quality = roundTo(clamp(company.quality + gain * 0.62, 0, 99), 1);
  company.capacity = roundTo(company.capacity * (1 + gain * 0.0045), 2);
  company.upgradeLevel = (company.upgradeLevel ?? 0) + 1;
  company.brand = roundTo(clamp(company.brand + gain * 0.08, 0, 99), 1);
  recordAction(state, group, {
    type: 'rnd',
    label: `向${company.name}追加研发投入`,
    detail: `投入 ${formatMoney(numericAmount)}，技术 +${gain.toFixed(1)}。`,
  });
  pushEvent(state, {
    type: 'player',
    severity: 'positive',
    headline: `${company.name}获得新一轮研发投入`,
    body: `集团投入 ${formatMoney(numericAmount)} 用于工艺与产品升级。技术能力提升 ${gain.toFixed(1)} 点，未来产品竞争力与利润率有望改善。`,
    tags: ['研发', INDUSTRY_BY_ID[company.industryId]?.shortName ?? '企业'],
    groupIds: [group.id],
    companyIds: [company.id],
    countryIds: [company.countryId],
    industryIds: [company.industryId],
  });
  refreshAfterAction(state);
  return success(`研发完成：技术 +${gain.toFixed(1)}，品质同步改善。`, { gain, cost: numericAmount });
}

/* ────────────────────────────── 收购 ────────────────────────────── */

export function acquisitionPrice(state, target) {
  if (!target) return null;
  const seller = state.world.groups[target.controllingGroupId ?? target.groupId];
  const restraintPremium = seller ? memorySellPremium(state, seller.id) : 0;
  if (target.forSale && target.askingPrice) {
    return roundTo(target.askingPrice * (1 + restraintPremium), 2);
  }
  const hostile = ruleEnabled(state, 'hostileTakeover');
  return roundTo(target.valuation * (hostile ? 1.32 : 1.24) * (1 + restraintPremium), 2);
}

/**
 * 收购资金结构：优先保留少量营运现金，其余不足部分以新增债务融资。
 * UI 与结算共用同一公式，避免确认页显示的融资额与实际扣款不一致。
 */
export function acquisitionFunding(state, price) {
  const group = getPlayerGroup(state);
  const borrowing = maxBorrowing(state);
  const cash = group?.cash ?? 0;
  const reserve = Math.min(3, cash * 0.12);
  const cashPortion = Math.max(0, Math.min(cash - reserve, price));
  const debtPortion = roundTo(Math.max(0, price - cashPortion), 2);
  return {
    cash,
    borrowing,
    available: roundTo(cash + borrowing, 2),
    cashPortion: roundTo(cashPortion, 2),
    debtPortion,
    reserve: roundTo(reserve, 2),
  };
}

export function acquisitionEligible(state, target) {
  if (!target || target.status !== 'active') return { eligible: false, reason: '企业不在正常经营状态。' };
  if (target.isPlayerOwned || target.groupId === state.player?.groupId) {
    return { eligible: false, reason: '这是你旗下的企业。' };
  }
  if (!ruleEnabled(state, 'mergers')) return { eligible: false, reason: '本局未开启并购机制。' };
  if (ownershipOf(target, state.player?.groupId) > 0.0001) {
    return {
      eligible: false,
      reason: '你已经持有该企业少数股权。请使用「增持至控股」完成控制权交易，避免重复支付。',
    };
  }
  const outsideOwners = Object.entries(target.ownership ?? {}).filter(
    ([ownerId, stake]) =>
      ownerId !== (target.controllingGroupId ?? target.groupId) &&
      (typeof stake === 'number' ? stake : stake.shares) > 0.0001,
  );
  if (outsideOwners.length > 0) {
    return {
      eligible: false,
      reason: '目标企业存在少数股东。整体收购必须先处理少数股权，建议使用「增持至控股」或协议转让。',
    };
  }
  const hostile = ruleEnabled(state, 'hostileTakeover');
  const seller = state.world.groups[target.groupId];
  if (!seller) return { eligible: false, reason: '找不到出售方。' };
  if (!hostile) {
    const voluntary = target.forSale || (target.distressMonths ?? 0) >= 2 || seller.cash < 1.5;
    if (!voluntary) {
      return {
        eligible: false,
        reason: '对方没有出售意愿；开启「恶意收购」后可以强行发起要约。',
      };
    }
  }
  return { eligible: true, hostile, seller };
}

export function listAcquisitionTargets(state) {
  return Object.values(state.world.companies)
    .filter((company) => company.status === 'active' && !company.isPlayerOwned)
    .map((company) => {
      const eligibility = acquisitionEligible(state, company);
      const price = acquisitionPrice(state, company);
      return {
        company,
        seller: state.world.groups[company.groupId],
        price,
        ...eligibility,
      };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return (a.price ?? 0) - (b.price ?? 0);
    });
}

export function actionAcquireCompany(state, { companyId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const target = state.world.companies[companyId];
  const eligibility = acquisitionEligible(state, target);
  if (!eligibility.eligible) return failure(eligibility.reason);
  const price = acquisitionPrice(state, target);
  const funding = acquisitionFunding(state, price);
  if (price > funding.available) {
    return failure(
      `收购要约需要 ${formatMoney(price)}，当前可动用现金与授信合计 ${formatMoney(funding.available)}。`,
    );
  }
  if (!boardAllows(state, price, 'acquisition', `收购${target.name}`)) {
    return failure('董事会否决了这笔收购。先恢复盈利与信心。');
  }
  const seller = eligibility.seller;
  const wasForSale = Boolean(target.forSale);
  const { debtPortion } = funding;
  let acquisitionLoan = null;
  if (debtPortion > 0) {
    const loanResult = issueLoan(state, {
      ownerType: 'group',
      ownerId: group.id,
      amount: debtPortion,
      termMonths: 36,
      purpose: `收购 ${target.name}`,
    });
    if (!loanResult.ok) return failure(loanResult.message);
    acquisitionLoan = loanResult.loan;
  }
  group.cash = roundTo((group.cash ?? 0) - price, 2);
  seller.cash = roundTo((seller.cash ?? 0) + price, 2);
  seller.companyIds = seller.companyIds.filter((id) => id !== target.id);
  setFullOwnership(state, target, group.id);
  target.forSale = false;
  target.askingPrice = null;
  target.ownershipChangedTick = state.clock.tick;
  group.companyIds.push(target.id);
  state.world.stats.playerAcquisitions = (state.world.stats.playerAcquisitions ?? 0) + 1;
  state.world.stats.acquisitions = (state.world.stats.acquisitions ?? 0) + 1;
  if (eligibility.hostile && !wasForSale) {
    seller.relations[group.id] = clamp((seller.relations[group.id] ?? 0) - 25, -100, 100);
    group.relations[seller.id] = clamp((group.relations[seller.id] ?? 0) - 18, -100, 100);
    if (ruleEnabled(state, 'boardSystem')) {
      state.player.board.confidence = clamp((state.player.board.confidence ?? 60) - 3, 0, 100);
    }
  }
  recordPlayerAggression(state, seller.id, {
    kind: 'acquisition',
    target: target.name,
    relationHit: eligibility.hostile ? 18 : 8,
    text: `玩家整体收购了${target.name}。本集团将提高剩余资产的出售价格，并保留更多防御性现金。`,
  });
  recordAction(state, group, {
    type: 'acquire',
    label: `收购${target.name}`,
    detail: `对价 ${formatMoney(price)}${debtPortion > 0 ? `，其中 ${formatMoney(debtPortion)} 通过债务融资` : ''}，卖方 ${seller.name}。`,
  });
  pushEvent(state, {
    type: 'acquisition',
    severity: 'neutral',
    headline: `${group.name}完成对${target.name}的收购`,
    body: `交易对价 ${formatMoney(price)}。${seller.name}出售资产，${group.name}取得${INDUSTRY_BY_ID[target.industryId]?.name ?? '相关产业'}的经营能力与客户网络。`,
    tags: ['收购', eligibility.hostile ? '敌意要约' : '协议收购'],
    groupIds: [group.id, seller.id],
    companyIds: [target.id],
    countryIds: [target.countryId],
    industryIds: [target.industryId],
  });
  refreshAfterAction(state);
  return success(
    `${target.name}已并入集团，对价 ${formatMoney(price)}${debtPortion > 0 ? `，新增融资 ${formatMoney(debtPortion)}` : ''}。`,
    { company: target, price, debtPortion },
  );
}

/* ────────────────────────────── 股权投资与控制权 ────────────────────────────── */

export function minorityStakePrice(state, target, shares, buyerGroupId = state.player?.groupId) {
  if (!target) return null;
  const seller = state.world.groups[target.controllingGroupId ?? target.groupId];
  const buyer = state.world.groups[buyerGroupId];
  const relation = seller?.relations?.[buyerGroupId] ?? 0;
  const pressure = (seller?.cash ?? 0) < 4 ? 0.045 : 0;
  const memoryPremium = clamp((seller?.memory?.sellRestraint ?? 0) * 0.04, 0, 0.08);
  const premium = 1.08 + pressure + memoryPremium + Math.max(0, -relation) * 0.002;
  const fair = Math.max(companyFairValue(target), target.valuation ?? 0);
  return roundTo(fair * clamp(Number(shares) || 0, 0, 0.49) * premium, 2);
}

export function actionBuyMinorityStake(state, { companyId, shares = 0.1 }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const target = state.world.companies[companyId];
  if (!target || target.status !== 'active') return failure('目标企业不在经营状态。');
  if (target.controllingGroupId === group.id) return failure('这是你控制的公司，无需购买少数股权。');
  const seller = state.world.groups[target.controllingGroupId];
  if (!seller) return failure('找不到目标企业的控制集团。');
  const numeric = clamp(roundTo(Number(shares), 3), 0.01, 0.25);
  const current = ownershipOf(target, group.id);
  if (current + numeric > 0.4999) return failure('少数股权上限为 49.99%；超过此线需发起控制权收购。');
  const price = minorityStakePrice(state, target, numeric, group.id);
  if (!price || price <= 0) return failure('无法计算股权价格。');
  const funding = acquisitionFunding(state, price);
  if (price > funding.available) {
    return failure(`股权对价 ${formatMoney(price)}，可动用现金与授信合计 ${formatMoney(funding.available)}。`);
  }
  const rng = new RNG(`${state.config.basic.seed}:stake:${state.clock.tick}:${target.id}:${group.id}`);
  const relation = seller.relations?.[group.id] ?? 0;
  const acceptance = clamp(
    0.34 +
      relation / 170 +
      seller.cooperation * 0.2 +
      (target.forSale ? 0.18 : 0) +
      (seller.cash < 4 ? 0.16 : 0) -
      (seller.memory?.sellRestraint ?? 0) * 0.18,
    0.08,
    0.92,
  );
  if (rng.next() > acceptance) {
    seller.relations[group.id] = clamp((seller.relations[group.id] ?? 0) + 1, -100, 100);
    return success(`${seller.name}暂时不愿出让股权。提高关系或等待其现金紧张时再试。`, {
      accepted: false,
    });
  }
  let loan = null;
  if (funding.debtPortion > 0) {
    const loanResult = issueLoan(state, {
      ownerType: 'group',
      ownerId: group.id,
      amount: funding.debtPortion,
      termMonths: 36,
      purpose: `收购 ${target.name} 少数股权`,
    });
    if (!loanResult.ok) return failure(loanResult.message);
    loan = loanResult.loan;
  }
  group.cash = roundTo(group.cash - price, 2);
  seller.cash = roundTo((seller.cash ?? 0) + price, 2);
  const actual = transferMinorityStake(state, target, seller.id, group.id, numeric, price);
  if (actual <= 0) {
    // 理论上不会发生；若发生，归还现金并取消贷款记录。
    group.cash = roundTo(group.cash + price, 2);
    seller.cash = roundTo(seller.cash - price, 2);
    if (loan) {
      loan.status = 'closed';
      group.debt = roundTo(group.debt - loan.balance, 2);
    }
    return failure('股权过户失败，资金已退回。');
  }
  state.world.stats.equityInvestments = (state.world.stats.equityInvestments ?? 0) + 1;
  recordAction(state, group, {
    type: 'equity',
    label: `买入${target.name} ${(actual * 100).toFixed(1)}% 股权`,
    detail: `对价 ${formatMoney(price)}，成为少数股东；不取得经营控制权。`,
  });
  pushEvent(state, {
    type: 'finance',
    severity: 'neutral',
    headline: `${group.name}入股${target.name}`,
    body: `交易对价 ${formatMoney(price)}，取得 ${(actual * 100).toFixed(1)}% 经济权益与投票权。${seller.name}仍保持控制权。少数股权可获得分红，但不合并经营。`,
    tags: ['股权投资', '少数股权', '分红权'],
    groupIds: [group.id, seller.id],
    companyIds: [target.id],
    countryIds: [target.countryId],
    industryIds: [target.industryId],
  });
  refreshAfterAction(state);
  return success(
    `已取得${target.name} ${(actual * 100).toFixed(1)}% 股权，对价 ${formatMoney(price)}。`,
    { shares: actual, price, loan },
  );
}

export function actionSellMinorityStake(state, { companyId, shares }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const target = state.world.companies[companyId];
  if (!target) return failure('企业不存在。');
  if (target.controllingGroupId === group.id) return failure('控制型子公司不能通过少数股权交易出售；请使用资产出售或分拆。');
  const held = ownershipOf(target, group.id);
  if (held <= 0.0001) return failure('你没有这家公司的少数股权。');
  const numeric = clamp(roundTo(Number(shares ?? held), 3), 0.001, held);
  const price = roundTo(Math.max(companyFairValue(target), target.valuation ?? 0) * numeric * 0.94, 2);
  const controller = state.world.groups[target.controllingGroupId];
  const buyerCash = Math.max(0, controller?.cash ?? 0);
  if (controller && buyerCash >= price) {
    controller.cash = roundTo(controller.cash - price, 2);
  }
  group.cash = roundTo(group.cash + price, 2);
  const stake = target.ownership[group.id];
  const current = typeof stake === 'number' ? stake : stake?.shares ?? 0;
  target.ownership[group.id] = {
    ...(typeof stake === 'object' ? stake : {}),
    shares: roundTo(Math.max(0, current - numeric), 4),
  };
  if (target.ownership[group.id].shares <= 0.0001) delete target.ownership[group.id];
  if (group.equityHoldings) {
    if (target.ownership[group.id]) {
      group.equityHoldings[companyId] = {
        ...group.equityHoldings[companyId],
        shares: target.ownership[group.id].shares,
      };
    } else {
      delete group.equityHoldings[companyId];
    }
  }
  state.world.stats.equityDivestments = (state.world.stats.equityDivestments ?? 0) + 1;
  recordAction(state, group, {
    type: 'equity',
    label: `出售${target.name} ${(numeric * 100).toFixed(1)}% 股权`,
    detail: `回笼资金 ${formatMoney(price)}。`,
  });
  refreshAfterAction(state);
  return success(`已出售 ${(numeric * 100).toFixed(1)}% 股权，回笼 ${formatMoney(price)}。`, {
    proceeds: price,
    shares: numeric,
  });
}

export function controlAcquisitionQuote(state, target) {
  if (!target) return null;
  const current = ownershipOf(target, state.player?.groupId);
  const needed = Math.max(0, 0.51 - current);
  const seller = state.world.groups[target.controllingGroupId];
  const relation = seller?.relations?.[state.player?.groupId] ?? 0;
  const memoryPremium = clamp((seller?.memory?.sellRestraint ?? 0) * 0.05, 0, 0.1);
  const hostile = ruleEnabled(state, 'hostileTakeover');
  const premium = (target.forSale ? 1.08 : hostile ? 1.26 : 1.16) + memoryPremium + Math.max(0, -relation) * 0.0015;
  const fair = Math.max(companyFairValue(target), target.valuation ?? 0);
  return {
    currentShares: current,
    neededShares: needed,
    targetShares: 0.51,
    fairValue: fair,
    premium: roundTo(premium, 3),
    price: roundTo(fair * needed * premium, 2),
    seller,
    hostile,
  };
}

export function actionAcquireControl(state, { companyId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'mergers')) return failure('本局未开启并购机制。');
  const group = getPlayerGroup(state);
  const target = state.world.companies[companyId];
  if (!target || target.status !== 'active') return failure('目标企业不在经营状态。');
  if (target.controllingGroupId === group.id) return failure('你已经控制这家企业。');
  const quote = controlAcquisitionQuote(state, target);
  if (!quote || quote.neededShares <= 0.0001) return failure('你已持有足够股份，无需再发起控制权交易。');
  const seller = quote.seller;
  if (!seller) return failure('找不到出售方。');
  const voluntary = target.forSale || (seller.cash ?? 0) < 2 || (target.distressMonths ?? 0) >= 2;
  if (!quote.hostile && !voluntary) {
    return failure('对方没有出让控制权的意愿；开启「恶意收购」后可发起敌意要约。');
  }
  const funding = acquisitionFunding(state, quote.price);
  if (quote.price > funding.available) {
    return failure(`控制权对价 ${formatMoney(quote.price)}，可动用资金 ${formatMoney(funding.available)}。`);
  }
  if (!boardAllows(state, quote.price, 'acquisition', `取得${target.name}控制权`)) {
    return failure('董事会否决了这次控制权收购。');
  }
  const rng = new RNG(`${state.config.basic.seed}:control:${state.clock.tick}:${target.id}`);
  const acceptance = clamp(
    0.22 +
      (seller.relations?.[group.id] ?? 0) / 140 +
      (target.forSale ? 0.2 : 0) +
      (seller.cash < 4 ? 0.18 : 0) -
      (seller.memory?.sellRestraint ?? 0) * 0.2 +
      (quote.hostile ? 0.16 : 0),
    0.06,
    0.9,
  );
  if (rng.next() > acceptance) {
    seller.relations[group.id] = clamp((seller.relations[group.id] ?? 0) - 2, -100, 100);
    return success(`${seller.name}拒绝了控制权转让提议。`, { accepted: false });
  }
  let loan = null;
  if (funding.debtPortion > 0) {
    const loanResult = issueLoan(state, {
      ownerType: 'group',
      ownerId: group.id,
      amount: funding.debtPortion,
      termMonths: 36,
      purpose: `收购 ${target.name} 控制权`,
    });
    if (!loanResult.ok) return failure(loanResult.message);
    loan = loanResult.loan;
  }
  group.cash = roundTo(group.cash - quote.price, 2);
  seller.cash = roundTo((seller.cash ?? 0) + quote.price, 2);
  const result = transferControl(state, target, seller.id, group.id, 0.51);
  target.ownershipChangedTick = state.clock.tick;
  target.forSale = false;
  target.askingPrice = null;
  state.world.stats.playerAcquisitions = (state.world.stats.playerAcquisitions ?? 0) + 1;
  state.world.stats.acquisitions = (state.world.stats.acquisitions ?? 0) + 1;
  group.relations[seller.id] = clamp((group.relations[seller.id] ?? 0) - (quote.hostile ? 16 : 4), -100, 100);
  seller.relations[group.id] = clamp((seller.relations[group.id] ?? 0) - (quote.hostile ? 22 : 5), -100, 100);
  recordPlayerAggression(state, seller.id, {
    kind: quote.hostile ? 'hostile-control' : 'control',
    target: target.name,
    relationHit: quote.hostile ? 22 : 8,
    text: `玩家取得${target.name}控制权，本集团保留${(result.sellerRetained * 100).toFixed(1)}%少数股权。集团将提高防御性现金并寻找新的合作网络。`,
  });
  recordAction(state, group, {
    type: 'control',
    label: `取得${target.name}控制权`,
    detail: `买入 ${(quote.neededShares * 100).toFixed(1)}% 股权，持股达到 ${(result.buyerShares * 100).toFixed(1)}%，卖方保留 ${(result.sellerRetained * 100).toFixed(1)}%。`,
  });
  pushEvent(state, {
    type: 'acquisition',
    severity: quote.hostile ? 'negative' : 'neutral',
    headline: `${group.name}取得${target.name}控制权`,
    body: `交易对价 ${formatMoney(quote.price)}。${group.name}持股达到 ${(result.buyerShares * 100).toFixed(1)}%，取得经营控制权；${seller.name}保留 ${(result.sellerRetained * 100).toFixed(1)}% 少数股权与分红权。`,
    tags: ['控制权', '股权投资', quote.hostile ? '敌意收购' : '协议转让'],
    groupIds: [group.id, seller.id],
    companyIds: [target.id],
    countryIds: [target.countryId],
  });
  refreshAfterAction(state);
  return success(
    `已取得${target.name}控制权，持股 ${(result.buyerShares * 100).toFixed(1)}%，对价 ${formatMoney(quote.price)}。`,
    { ...result, price: quote.price, loan },
  );
}

export function actionSetPricePosition(state, { companyId, pricePosition }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id || company.status !== 'active') {
    return failure('只能调整自己控制企业的价格。');
  }
  const numeric = Number(pricePosition);
  if (!Number.isFinite(numeric) || numeric < 0.8 || numeric > 1.3) {
    return failure('价格定位必须在市场均价的 80%–130% 之间。');
  }
  company.pricePosition = roundTo(numeric, 3);
  company.pricingMode = 'custom';
  company.priceHistory = Array.isArray(company.priceHistory) ? company.priceHistory : [];
  company.priceHistory.push({ tick: state.clock.tick, position: company.pricePosition });
  if (company.priceHistory.length > 24) company.priceHistory.shift();
  recordAction(state, group, {
    type: 'pricing',
    label: `将${company.name}价格定位调整为市场均价的 ${(numeric * 100).toFixed(0)}%`,
    detail: '下月市场撮合时生效；低价换份额，高价换单位收入。',
  });
  refreshAfterAction(state);
  return success(`价格定位已调整为 ${(numeric * 100).toFixed(0)}%，将在下月生效。`, {
    pricePosition: company.pricePosition,
  });
}

/* ────────────────────────────── 合并重组 ────────────────────────────── */

export function actionMergeCompanies(state, { survivorId, absorbedId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'mergers')) return failure('本局未开启并购重组机制。');
  const group = getPlayerGroup(state);
  const survivor = state.world.companies[survivorId];
  const absorbed = state.world.companies[absorbedId];
  if (!survivor || !absorbed || survivor.id === absorbed.id) return failure('请选择两家不同的企业。');
  if (survivor.groupId !== group.id || absorbed.groupId !== group.id) {
    return failure('只能合并自己旗下的企业。');
  }
  if (survivor.status !== 'active' || absorbed.status !== 'active') return failure('企业状态不允许合并。');
  if (survivor.industryId !== absorbed.industryId) return failure('只有同一产业的企业可以整合。');
  const fee = 0.8;
  if (group.cash < fee) return failure('现金不足以支付重组费用。');
  group.cash = roundTo(group.cash - fee, 2);
  const totalAssets = survivor.assets + absorbed.assets;
  const totalLiabilities = survivor.liabilities + absorbed.liabilities;
  const combinedCash = survivor.cash + absorbed.cash;
  const weightedQuality =
    (survivor.quality * survivor.capacity + absorbed.quality * absorbed.capacity) /
    Math.max(0.1, survivor.capacity + absorbed.capacity);
  const weightedTech =
    (survivor.technology * survivor.capacity + absorbed.technology * absorbed.capacity) /
    Math.max(0.1, survivor.capacity + absorbed.capacity);
  survivor.assets = roundTo(totalAssets, 2);
  survivor.liabilities = roundTo(totalLiabilities, 2);
  survivor.cash = roundTo(combinedCash, 2);
  survivor.equity = roundTo(totalAssets - totalLiabilities, 2);
  survivor.capacity = roundTo(survivor.capacity + absorbed.capacity, 2);
  survivor.nominalCapacity = survivor.capacity;
  survivor.employees += absorbed.employees;
  survivor.quality = roundTo(clamp(Math.max(survivor.quality, weightedQuality) + 2, 0, 99), 1);
  survivor.technology = roundTo(Math.max(survivor.technology, weightedTech), 1);
  survivor.brand = roundTo(clamp(Math.max(survivor.brand, absorbed.brand) + 2.5, 0, 99), 1);
  survivor.fixedCostRate = roundTo(survivor.fixedCostRate * 0.9, 4);
  survivor.footprint = [...new Set([...survivor.footprint, ...absorbed.footprint])];
  survivor.upgradeLevel = Math.max(survivor.upgradeLevel ?? 0, absorbed.upgradeLevel ?? 0);
  survivor.name = survivor.capacity >= absorbed.capacity ? survivor.name : survivor.name;
  group.companyIds = group.companyIds.filter((id) => id !== absorbed.id);
  absorbed.status = 'merged';
  absorbed.mergedInto = survivor.id;
  absorbed.valuation = 0;
  for (const project of group.projects ?? []) {
    if (project.companyId === absorbed.id) project.companyId = survivor.id;
  }
  state.world.stats.mergers = (state.world.stats.mergers ?? 0) + 1;
  recordAction(state, group, {
    type: 'merger',
    label: `${survivor.name}吸收合并${absorbed.name}`,
    detail: '整合客户网络与后台职能，固定成本率下降 10%。',
  });
  pushEvent(state, {
    type: 'player',
    severity: 'positive',
    headline: `${group.name}完成内部重组`,
    body: `${absorbed.name}被并入${survivor.name}，重复的管理与渠道职能得到整合。新主体的固定成本率下降 10%，但文化融合仍需时间。`,
    tags: ['重组', INDUSTRY_BY_ID[survivor.industryId]?.shortName ?? '产业'],
    groupIds: [group.id],
    companyIds: [survivor.id, absorbed.id],
    countryIds: [survivor.countryId],
  });
  refreshAfterAction(state);
  return success(`${absorbed.name}已并入${survivor.name}，固定成本率下降 10%。`, { survivor });
}

/* ────────────────────────────── 区域投资 ────────────────────────────── */

export const REGIONAL_INVESTMENT_TYPES = Object.freeze({
  infrastructure: {
    name: '基础设施',
    description: '改善交通、能源与数字网络，降低物流成本并提升长期增长潜力。',
    field: 'infrastructure',
    developmentKey: 'infrastructureInvestment',
  },
  training: {
    name: '职业培训',
    description: '与本地院校和企业合作培养技术工人，提高生产率并缓解用工短缺。',
    field: 'training',
    developmentKey: 'trainingInvestment',
  },
  sanitation: {
    name: '公共卫生',
    description: '改善工业卫生与公共医疗，降低缺勤率和运营风险。',
    field: 'sanitation',
    developmentKey: 'healthInvestment',
  },
});

export function actionInvestRegion(state, { regionId, kind, amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const region = state.world.regions[regionId];
  const meta = REGIONAL_INVESTMENT_TYPES[kind];
  const numericAmount = roundTo(Number(amount), 1);
  if (!region || !meta) return failure('投资对象或类型无效。');
  if (!Number.isFinite(numericAmount) || numericAmount < 1) return failure('单次区域投资至少为 1M¤。');
  if (numericAmount > group.cash) return failure('现金不足。');
  if (!boardAllows(state, numericAmount, 'strategy', `投资${region.name}${meta.name}`)) {
    return failure('董事会否决了这笔公共投资。');
  }
  const current = region[meta.field];
  const residual = Math.max(2, 100 - current);
  const effectiveness = clamp(
    (0.55 + Math.sqrt(residual) / 16) * (1 + (55 - region.corruption) / 220),
    0.25,
    1.2,
  );
  const gain = clamp((0.7 + Math.sqrt(numericAmount) * 1.48) * effectiveness, 0.6, 8);
  region[meta.field] = clamp(roundTo(current + gain, 1), 0, 99);
  region.businessClimate = clamp(roundTo(region.businessClimate + gain * 0.16, 1), 0, 99);
  if (kind === 'sanitation') {
    region.consumerPower = clamp(roundTo(region.consumerPower + gain * 0.05, 1), 0, 99);
  }
  region.development = region.development ?? {};
  region.development[meta.developmentKey] =
    (region.development[meta.developmentKey] ?? 0) + numericAmount;
  group.cash = roundTo(group.cash - numericAmount, 2);
  addRegionalInfluence(state, group.id, region.id, numericAmount * 10 + gain * 8);
  recordAction(state, group, {
    type: 'region-invest',
    label: `投资${region.name}${meta.name}`,
    detail: `投入 ${formatMoney(numericAmount)}，${meta.name}指数 +${gain.toFixed(1)}。`,
  });
  pushEvent(state, {
    type: 'player',
    severity: 'positive',
    headline: `${group.name}参与${region.name}的${meta.name}建设`,
    body: `集团投入 ${formatMoney(numericAmount)} 改善当地${meta.name}，${meta.name}指数提升 ${gain.toFixed(1)} 点。这类投资同时提高区域营商环境与集团影响力。`,
    tags: ['区域投资', region.name, meta.name],
    groupIds: [group.id],
    countryIds: [region.countryId],
  });
  refreshAfterAction(state);
  return success(`${meta.name}投资完成：地区指数 +${gain.toFixed(1)}，集团影响力上升。`, {
    gain,
    cost: numericAmount,
  });
}

export function actionMarketingCampaign(state, { regionId, companyId, amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const region = state.world.regions[regionId];
  const company = state.world.companies[companyId];
  const numericAmount = roundTo(Number(amount), 1);
  if (!region || !company || company.groupId !== group.id) return failure('请选择自己旗下的企业与有效区域。');
  if (!Number.isFinite(numericAmount) || numericAmount < 0.5) return failure('品牌推广至少投入 0.5M¤。');
  if (numericAmount > group.cash) return failure('现金不足。');
  group.cash = roundTo(group.cash - numericAmount, 2);
  const gain = clamp(Math.sqrt(numericAmount) * 1.4, 0.6, 6);
  company.brand = clamp(roundTo(company.brand + gain, 1), 0, 99);
  region.development = region.development ?? {};
  region.development.marketingInvestment = (region.development.marketingInvestment ?? 0) + numericAmount;
  addRegionalInfluence(state, group.id, region.id, numericAmount * 7);
  recordAction(state, group, {
    type: 'marketing',
    label: `为${company.name}在${region.name}投放品牌广告`,
    detail: `预算 ${formatMoney(numericAmount)}，品牌 +${gain.toFixed(1)}。`,
  });
  refreshAfterAction(state);
  return success(`推广完成：品牌 +${gain.toFixed(1)}，区域影响力提升。`, { gain, cost: numericAmount });
}

/* ────────────────────────────── 金融操作 ────────────────────────────── */

export function maxBorrowing(state) {
  const group = getPlayerGroup(state);
  if (!group || !ruleEnabled(state, 'bankLoans')) return 0;
  return roundTo(borrowingCapacity(state, 'group', group.id), 1);
}

export function actionBorrow(state, { amount, termMonths = 36 }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'bankLoans')) return failure('本局未开启银行贷款机制。');
  const group = getPlayerGroup(state);
  const numericAmount = roundTo(Number(amount), 1);
  const capacity = maxBorrowing(state);
  if (!Number.isFinite(numericAmount) || numericAmount < 1) return failure('单次贷款至少为 1M¤。');
  if (numericAmount > capacity) return failure(`授信额度不足，当前最多可新增 ${formatMoney(capacity)}。`);
  if (!boardAllows(state, numericAmount, 'financing', `新增 ${formatMoney(numericAmount)} 银行贷款`)) {
    return failure('董事会否决了这次融资。');
  }
  const result = issueLoan(state, {
    ownerType: 'group',
    ownerId: group.id,
    amount: numericAmount,
    termMonths,
    purpose: '集团经营与资本开支',
  });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'borrow',
    label: `新增 ${termMonths} 个月期银行贷款 ${formatMoney(numericAmount)}`,
    detail: `年化利率 ${(result.quote.annualRate * 100).toFixed(2)}%，月供 ${formatMoney(result.quote.monthlyPayment)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, { amount: numericAmount, loan: result.loan, quote: result.quote });
}

export function actionRepayDebt(state, { amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const numericAmount = roundTo(Number(amount), 1);
  if (!Number.isFinite(numericAmount) || numericAmount < 1) return failure('单次还款至少为 1M¤。');
  if (numericAmount > group.cash) return failure('现金不足。');
  if (numericAmount > (group.debt ?? 0)) return failure('还款金额超过当前集团负债。');
  const result = repayDebt(state, { ownerType: 'group', ownerId: group.id, amount: numericAmount });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'repay',
    label: `偿还银行借款 ${formatMoney(result.paid)}`,
    detail: '利息负担下降，资产负债表改善。',
  });
  refreshAfterAction(state);
  return success(`已偿还 ${formatMoney(result.paid)} 债务。`, { amount: result.paid });
}

export function loanQuoteForPlayer(state, amount, termMonths) {
  const group = getPlayerGroup(state);
  if (!group) return null;
  return quoteLoan(state, 'group', group.id, amount, termMonths);
}

/* ────────────────────────────── 房地产 ────────────────────────────── */

export function actionBuyProperty(state, { regionId, amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'realEstate')) return failure('本局未开启房地产市场。');
  const group = getPlayerGroup(state);
  const region = state.world.regions[regionId];
  const numericAmount = roundTo(Number(amount), 1);
  if (!region) return failure('区域无效。');
  if (!Number.isFinite(numericAmount) || numericAmount < 2) return failure('物业投资至少为 2M¤。');
  if (numericAmount > group.cash) return failure('现金不足。');
  const yieldRate = clamp(0.074 - region.landCost / 2400 + region.consumerPower / 5200, 0.025, 0.085);
  const holding = {
    id: `property-${group.id}-${state.clock.tick}-${state.player.holdings.realEstate.length + 1}`,
    groupId: group.id,
    regionId,
    purchasePrice: numericAmount,
    currentValue: numericAmount,
    yieldRate: roundTo(yieldRate, 4),
    monthlyIncome: roundTo((numericAmount * yieldRate) / 12, 3),
    purchasedTick: state.clock.tick,
    lastPropertyIndex: region.propertyIndex,
  };
  group.cash = roundTo(group.cash - numericAmount, 2);
  state.player.holdings.realEstate.push(holding);
  recordAction(state, group, {
    type: 'property',
    label: `购入${region.name}收益型物业`,
    detail: `投资 ${formatMoney(numericAmount)}，预估年化租金回报 ${(yieldRate * 100).toFixed(1)}%。`,
  });
  refreshAfterAction(state);
  return success(`已购入${region.name}物业，计入每月租金收入。`, { holding });
}

export function actionSellProperty(state, { holdingId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const holdings = state.player.holdings.realEstate;
  const index = holdings.findIndex((item) => item.id === holdingId);
  if (index < 0) return failure('找不到这项物业。');
  const holding = holdings[index];
  const region = state.world.regions[holding.regionId];
  const proceeds = roundTo(holding.currentValue * 0.97, 2);
  group.cash = roundTo(group.cash + proceeds, 2);
  holdings.splice(index, 1);
  recordAction(state, group, {
    type: 'property',
    label: `出售${region?.name ?? ''}物业`,
    detail: `回笼资金 ${formatMoney(proceeds)}。`,
  });
  refreshAfterAction(state);
  return success(`物业已出售，回笼 ${formatMoney(proceeds)}。`, { proceeds });
}

/* ────────────────────────────── 商品期货 ────────────────────────────── */

export function actionOpenFutures(state, { contractId, direction, notional }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'futures')) return failure('本局未开启商品期货机制。');
  const group = getPlayerGroup(state);
  const result = openPosition(state, { contractId, direction, notional });
  if (!result.ok) return failure(result.message);
  const definition = FUTURES_CONTRACTS.find((item) => item.id === contractId);
  recordAction(state, group, {
    type: 'futures',
    label: `${direction === 'long' ? '做多' : '做空'}${definition?.name ?? '商品期货'}`,
    detail: `名义金额 ${formatMoney(result.position.notional)}，保证金 ${formatMoney(result.margin)}，手续费 ${formatMoney(result.fee)}。`,
  });
  refreshAfterAction(state);
  return success(
    `${definition?.name ?? '期货'}${direction === 'long' ? '多头' : '空头'}已建立，保证金 ${formatMoney(result.margin)}。`,
    { position: result.position },
  );
}

export function actionCloseFutures(state, { positionId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const result = closePosition(state, { positionId });
  if (!result.ok) return failure(result.message);
  const position = result.position;
  const direction = position.direction === 'long' ? '多' : '空';
  recordAction(state, getPlayerGroup(state), {
    type: 'futures',
    label: `平仓${position.contractName}${direction}头`,
    detail: `保证金与盈亏合计回笼 ${formatMoney(result.value)}。`,
  });
  const severity = result.pnl >= 0 ? 'positive' : 'warning';
  pushEvent(state, {
    type: 'market',
    severity,
    headline: `${position.contractName}${direction}头平仓`,
    body: `初始保证金 ${formatMoney(position.margin)}，已实现盈亏 ${result.pnl >= 0 ? '+' : ''}${formatMoney(result.pnl)}。头寸结算后释放 ${formatMoney(result.value)} 现金。`,
    tags: ['商品期货', position.contractName],
    groupIds: [state.player.groupId],
  });
  refreshAfterAction(state);
  return success(
    `已平仓，${result.pnl >= 0 ? '实现盈利' : '实现亏损'} ${formatMoney(Math.abs(result.pnl))}。`,
    { value: result.value, pnl: result.pnl },
  );
}

export function listFuturesPositions(state) {
  if (!ruleEnabled(state, 'futures')) return [];
  return (state.player?.holdings?.futures ?? []).map((position) => summarizePosition(state, position));
}

/* ────────────────────────────── 战略与联盟 ────────────────────────────── */

export function actionSetStrategy(state, { dividendRate, riskAppetite, posture }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const strategy = state.player.strategy;
  if (dividendRate != null) {
    const numeric = Number(dividendRate);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 0.6) return failure('分红率必须在 0% 到 60% 之间。');
    strategy.dividendRate = roundTo(numeric, 3);
  }
  if (riskAppetite != null) {
    const numeric = Number(riskAppetite);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1) return failure('风险偏好无效。');
    strategy.riskAppetite = roundTo(numeric, 2);
  }
  if (posture && ['growth', 'balanced', 'profit', 'innovation'].includes(posture)) {
    strategy.posture = posture;
  }
  const group = getPlayerGroup(state);
  group.riskTolerance = strategy.riskAppetite;
  recordAction(state, group, {
    type: 'strategy',
    label: '更新集团战略参数',
    detail: `分红率 ${(strategy.dividendRate * 100).toFixed(0)}%，风险偏好 ${(strategy.riskAppetite * 100).toFixed(0)}%。`,
  });
  return success('集团战略已更新，将在下一次月度结算中生效。');
}

/* ────────────────────────────── 出售与分拆 ────────────────────────────── */

export function actionSellCompany(state, { companyId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id || company.status !== 'active') {
    return failure('只能出售自己控制的正常经营企业。');
  }
  if (group.companyIds.length <= 1) return failure('集团至少需要保留一家核心企业。');
  if (ownershipOf(company, group.id) < 0.999) {
    return failure('该企业仍有少数股东，整体出售前需要先完成股权整合。');
  }
  const price = roundTo(Math.max(companyFairValue(company), company.valuation ?? 0) * 1.02, 2);
  const candidates = Object.values(state.world.groups)
    .filter((buyer) => !buyer.isPlayer && buyer.status === 'active' && (buyer.cash ?? 0) >= price)
    .sort((a, b) => {
      const fitA = a.preferredIndustries?.includes(company.industryId) ? 1 : 0;
      const fitB = b.preferredIndustries?.includes(company.industryId) ? 1 : 0;
      return fitB - fitA || (b.cash ?? 0) - (a.cash ?? 0);
    });
  const buyer = candidates[0];
  if (!buyer) return failure('当前没有现金充足且愿意接手的买家。');
  if (!boardAllows(state, price, 'acquisition', `出售${company.name}`)) {
    return failure('董事会否决了这项资产出售。');
  }
  buyer.cash = roundTo(buyer.cash - price, 2);
  group.cash = roundTo(group.cash + price, 2);
  group.companyIds = group.companyIds.filter((id) => id !== company.id);
  buyer.companyIds = buyer.companyIds ?? [];
  if (!buyer.companyIds.includes(company.id)) buyer.companyIds.push(company.id);
  setFullOwnership(state, company, buyer.id);
  company.forSale = false;
  company.askingPrice = null;
  state.world.stats.divestitures = (state.world.stats.divestitures ?? 0) + 1;
  recordAction(state, group, {
    type: 'divest',
    label: `出售${company.name}`,
    detail: `对价 ${formatMoney(price)}，买方 ${buyer.name}。`,
  });
  pushEvent(state, {
    type: 'acquisition',
    severity: 'neutral',
    headline: `${group.name}出售${company.name}`,
    body: `交易对价 ${formatMoney(price)}。${buyer.name}取得完整所有权与经营控制权，${group.name}回笼现金并收缩产业边界。`,
    tags: ['资产出售', '业务重组'],
    groupIds: [group.id, buyer.id],
    companyIds: [company.id],
    countryIds: [company.countryId],
    industryIds: [company.industryId],
  });
  refreshAfterAction(state);
  return success(`已出售${company.name}，回笼 ${formatMoney(price)}。`, { price, buyer });
}

export function actionSpinOffCompany(state, { companyId, share = 0.25 }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id || company.status !== 'active') {
    return failure('只能分拆自己控制的正常经营企业。');
  }
  if (ownershipOf(company, group.id) < 0.999) {
    return failure('存在少数股东的企业不能直接分拆资产；请先完成股权整合。');
  }
  const fraction = clamp(Number(share) || 0.25, 0.1, 0.5);
  if ((company.assets ?? 0) * fraction < 2) return failure('企业规模过小，暂不适合分拆。');
  if ((company.capacity ?? 0) * fraction < 1) return failure('分拆后的产能过小。');
  const fee = 0.8;
  if ((group.cash ?? 0) < fee) return failure('现金不足以支付分拆重组费用。');
  const id = `co-player-spin-${state.clock.tick}-${Object.keys(state.world.companies).length + 1}`;
  const name = `${company.name}·${INDUSTRY_BY_ID[company.industryId]?.shortName ?? '新'}事业部`;
  const child = {
    ...structuredClone(company),
    id,
    name,
    groupId: group.id,
    controllingGroupId: group.id,
    isPlayerOwned: true,
    assets: roundTo((company.assets ?? 0) * fraction, 2),
    liabilities: roundTo((company.liabilities ?? 0) * fraction, 2),
    equity: roundTo(((company.assets ?? 0) * fraction) - ((company.liabilities ?? 0) * fraction), 2),
    cash: roundTo((company.cash ?? 0) * fraction, 2),
    capacity: roundTo((company.capacity ?? 0) * fraction, 2),
    nominalCapacity: roundTo((company.nominalCapacity ?? company.capacity ?? 0) * fraction, 2),
    employees: Math.max(4, Math.round((company.employees ?? 0) * fraction)),
    ownership: { [group.id]: { shares: 1, economic: 1, voting: 1, acquiredTick: state.clock.tick } },
    monthly: {},
    ttm: { revenue: 0, profit: 0 },
    history: [],
    contracts: [],
    manager: null,
    managerCandidates: [],
    newCompany: true,
    spunOffFrom: company.id,
    foundedYear: state.clock.year,
    foundedTick: state.clock.tick,
    status: 'active',
  };
  child.workforce = {
    ...company.workforce,
    employees: child.employees,
    requiredEmployees: Math.max(4, Math.round((company.workforce?.requiredEmployees ?? child.employees) * fraction)),
    skill: company.workforce?.skill ?? 60,
    morale: 62,
    wageBill: 0,
    lastUpdatedTick: state.clock.tick,
  };
  child.production = {
    ...company.production,
    effectiveCapacity: roundTo((company.capacity ?? 0) * fraction, 2),
  };
  child.footprint = [...(company.footprint ?? [company.countryId])];
  initializeCompanyInstitutions(state, child);
  state.world.companies[id] = child;
  group.companyIds.push(id);
  group.cash = roundTo(group.cash - fee, 2);
  company.assets = roundTo(Math.max(0, (company.assets ?? 0) - child.assets), 2);
  company.liabilities = roundTo(Math.max(0, (company.liabilities ?? 0) - child.liabilities), 2);
  company.equity = roundTo(company.assets - company.liabilities, 2);
  company.cash = roundTo(Math.max(0, (company.cash ?? 0) - child.cash), 2);
  company.capacity = roundTo(Math.max(0.2, (company.capacity ?? 0) - child.capacity), 2);
  company.nominalCapacity = roundTo(Math.max(0.2, (company.nominalCapacity ?? company.capacity) - child.nominalCapacity), 2);
  company.employees = Math.max(4, Math.round((company.employees ?? 0) - child.employees));
  if (company.workforce) company.workforce.employees = company.employees;
  state.world.stats.spinoffs = (state.world.stats.spinoffs ?? 0) + 1;
  recordAction(state, group, {
    type: 'spinoff',
    label: `分拆${child.name}`,
    detail: `将${(fraction * 100).toFixed(0)}%的资产、产能与员工划入新子公司。`,
  });
  pushEvent(state, {
    type: 'group',
    severity: 'neutral',
    headline: `${group.name}分拆${child.name}`,
    body: `新公司由集团全资持有，承接原企业约 ${(fraction * 100).toFixed(0)}% 的资产与产能。分拆有利于业务聚焦，但也会产生额外协调成本。`,
    tags: ['分拆', '组织重组'],
    groupIds: [group.id],
    companyIds: [company.id, child.id],
    countryIds: [company.countryId],
    industryIds: [company.industryId],
  });
  refreshAfterAction(state);
  return success(`${child.name}已分拆并纳入集团，支付重组费用 ${formatMoney(fee)}。`, { company: child });
}

/* ────────────────────────────── 经理与用工 ────────────────────────────── */

export function actionHireManager(state, { companyId, managerId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id || company.status !== 'active') {
    return failure('只能为自己控制的企业聘请经理。');
  }
  const result = hireManager(state, company, managerId);
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'manager',
    label: `${company.name}聘请${result.manager.name}担任经理`,
    detail: `签约金 ${formatMoney(result.cost)}，月薪 ${formatMoney(result.manager.salary)}。`,
  });
  pushEvent(state, {
    type: 'management',
    severity: 'positive',
    headline: `${company.name}任命新经理`,
    body: `${result.manager.name}拥有${result.manager.preferenceName}偏好，综合能力 ${Math.round(result.manager.overall * 100)}。其能力将影响自动化经营与成本控制。`,
    tags: ['经理人', '企业管理'],
    groupIds: [group.id],
    companyIds: [company.id],
    countryIds: [company.countryId],
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionFireManager(state, { companyId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id) return failure('只能解聘自己控制企业的经理。');
  const result = fireManager(state, company);
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'manager',
    label: `解聘${company.name}经理`,
    detail: `支付解约补偿 ${formatMoney(result.cost)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionHireStaff(state, { companyId, count }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id) return failure('只能为自己控制的企业招聘。');
  const result = hireEmployees(state, { companyId, count });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'workforce',
    label: `${company.name}招聘 ${result.count} 名员工`,
    detail: `招聘成本 ${formatMoney(result.cost)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionTrainStaff(state, { companyId, amount }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id) return failure('只能培训自己控制企业的员工。');
  const result = trainEmployees(state, { companyId, amount });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'workforce',
    label: `${company.name}开展员工培训`,
    detail: `预算 ${formatMoney(result.cost)}，技能 +${result.gain}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionLayoffStaff(state, { companyId, count }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const company = state.world.companies[companyId];
  if (!company || company.controllingGroupId !== group.id) return failure('只能裁减自己控制企业的员工。');
  const result = layoffEmployees(state, { companyId, count });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'workforce',
    label: `${company.name}裁减 ${result.count} 名员工`,
    detail: `支付遣散费 ${formatMoney(result.cost)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionSwapEquity(
  state,
  { partnerGroupId, playerCompanyId, partnerCompanyId, percent = 0.03 },
) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const partner = state.world.groups[partnerGroupId];
  const playerCompany = state.world.companies[playerCompanyId];
  const partnerCompany = state.world.companies[partnerCompanyId];
  const ratio = clamp(Number(percent) || 0.03, 0.01, 0.1);
  if (!partner || partner.isPlayer || partner.status !== 'active') return failure('合资/换股伙伴无效。');
  if (!playerCompany || playerCompany.controllingGroupId !== group.id || playerCompany.status !== 'active') {
    return failure('请选择你控制的正常经营企业。');
  }
  if (!partnerCompany || partnerCompany.controllingGroupId !== partner.id || partnerCompany.status !== 'active') {
    return failure('请选择伙伴控制的正常经营企业。');
  }
  if (ownershipOf(playerCompany, partner.id) + ratio > 0.4999 || ownershipOf(partnerCompany, group.id) + ratio > 0.4999) {
    return failure('换股后单一少数持股不能超过 49.99%。');
  }
  const relation = group.relations?.[partner.id] ?? 0;
  const chance = clamp(0.25 + relation / 170 + partner.cooperation * 0.3, 0.05, 0.92);
  const rng = new RNG(`${state.config.basic.seed}:swap:${state.clock.tick}:${partner.id}`);
  if (rng.next() > chance) return success(`${partner.name}暂时没有换股兴趣。`, { accepted: false });
  const playerStake = transferMinorityStake(
    state,
    playerCompany,
    group.id,
    partner.id,
    ratio,
    companyFairValue(playerCompany) * ratio,
  );
  const partnerStake = transferMinorityStake(
    state,
    partnerCompany,
    partner.id,
    group.id,
    ratio,
    companyFairValue(partnerCompany) * ratio,
  );
  if (playerStake <= 0 || partnerStake <= 0) return failure('换股未能完成。');
  group.relations[partner.id] = clamp((group.relations[partner.id] ?? 0) + 12, -100, 100);
  partner.relations[group.id] = clamp((partner.relations[group.id] ?? 0) + 12, -100, 100);
  recordAction(state, group, {
    type: 'equity-swap',
    label: `与${partner.name}进行 ${(ratio * 100).toFixed(1)}% 股权互换`,
    detail: `${playerCompany.name} ⇄ ${partnerCompany.name}，不改变控制权。`,
  });
  pushEvent(state, {
    type: 'contract',
    severity: 'neutral',
    headline: `${group.name}与${partner.name}交叉持股`,
    body: `双方各以 ${(ratio * 100).toFixed(1)}% 少数股权进行互换，不涉及现金与经营控制权。交叉持股会加深利益绑定，也降低敌意收购的吸引力。`,
    tags: ['股权交换', '战略合作'],
    groupIds: [group.id, partner.id],
    companyIds: [playerCompany.id, partnerCompany.id],
  });
  refreshAfterAction(state);
  return success(
    `已与${partner.name}完成 ${(ratio * 100).toFixed(1)}% 交叉持股，双方仍保持各自控制权。`,
    { accepted: true, playerStake, partnerStake },
  );
}

/* ────────────────────────────── 商业合同 ────────────────────────────── */

export function listSupplyPartners(state, buyerCompanyId) {
  const group = getPlayerGroup(state);
  const buyer = state.world.companies[buyerCompanyId];
  if (!group || !buyer || buyer.controllingGroupId !== group.id) return [];
  return supplyPartnerCandidates(state, buyerCompanyId);
}

export function actionCreateSupplyContract(
  state,
  { buyerCompanyId, supplierCompanyId, monthlyValue = 2, months = 12, discount = 0.04 },
) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const buyer = state.world.companies[buyerCompanyId];
  if (!buyer || buyer.controllingGroupId !== group.id) return failure('买方必须是你控制的企业。');
  const result = createSupplyContract(state, {
    buyerCompanyId,
    supplierCompanyId,
    monthlyValue,
    months,
    discount,
  });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'contract',
    label: `签订长期采购合同`,
    detail: `${buyer.name}向供应商月采购 ${formatMoney(result.agreement.monthlyValue)}，期限 ${result.agreement.totalMonths} 个月。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function listLicensePartners(state, licenseeCompanyId) {
  const group = getPlayerGroup(state);
  const licensee = state.world.companies[licenseeCompanyId];
  if (!group || !licensee || licensee.controllingGroupId !== group.id) return [];
  return licensePartnerCandidates(state, licenseeCompanyId);
}

export function actionCreateLicenseAgreement(
  state,
  { licenseeCompanyId, licensorCompanyId, monthlyFee = 1, months = 24 },
) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const licensee = state.world.companies[licenseeCompanyId];
  if (!licensee || licensee.controllingGroupId !== group.id) return failure('被授权方必须是你控制的企业。');
  const result = createLicenseAgreement(state, {
    licenseeCompanyId,
    licensorCompanyId,
    monthlyFee,
    months,
  });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'contract',
    label: `签订技术授权合同`,
    detail: `${licensee.name}获得外部技术授权，月度许可费 ${formatMoney(result.agreement.monthlyFee)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

/* ────────────────────────────── 债券 ────────────────────────────── */

export function actionBuyBond(state, { bondId, faceValue }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const result = buyBond(state, { bondId, faceValue });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'bond',
    label: `买入 ${result.holding.issuerName}国债`,
    detail: `面值 ${formatMoney(result.holding.faceValue)}，支付 ${formatMoney(result.price)}，票息 ${(result.holding.couponRate * 100).toFixed(2)}%。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionSellBond(state, { holdingId, faceValue }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const result = sellBond(state, { holdingId, faceValue });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'bond',
    label: '卖出债券持仓',
    detail: `回笼 ${formatMoney(result.proceeds)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

/* ────────────────────────────── 组织与治理 ────────────────────────────── */

export function actionSetBoardMode(state, { mode }) {
  const result = setBoardMode(state, mode);
  return result.ok
    ? success(result.message, { mode })
    : failure(result.message);
}

export function actionBuildRegionalHQ(state, { regionId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  if (!boardAllows(state, 6, 'build', `在区域建设总部`)) {
    return failure('董事会否决了区域总部建设。');
  }
  const result = buildRegionalHeadquarters(state, group, regionId);
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'management',
    label: `在${result.region.name}设立区域总部`,
    detail: `投入 ${formatMoney(result.cost)}，提升跨区域管理能力。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionUpgradeManagementSystem(state) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const next = (group.management?.systemsLevel ?? 0) + 1;
  if (!boardAllows(state, next >= 3 ? 18 : 9, 'build', '升级集团管理系统')) {
    return failure('董事会否决了管理系统投资。');
  }
  const result = upgradeManagementSystem(state, group);
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'management',
    label: `升级集团管理系统至 ${result.name}`,
    detail: `投入 ${formatMoney(result.cost)}，管理容量与协同效率提升。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionHireExecutive(state, { role = '战略', ability = 62 } = {}) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  const group = getPlayerGroup(state);
  const result = hireExecutive(state, group, { role, ability });
  if (!result.ok) return failure(result.message);
  recordAction(state, group, {
    type: 'management',
    label: `聘请${result.executive.name}担任${role}`,
    detail: `签约金 ${formatMoney(result.cost)}，月度薪酬 ${formatMoney(result.executive.salary)}。`,
  });
  refreshAfterAction(state);
  return success(result.message, result);
}

export function actionProposeAlliance(state, { targetGroupId }) {
  const invalid = checkPlayable(state);
  if (invalid) return failure(invalid);
  if (!ruleEnabled(state, 'businessAlliances')) return failure('本局未开启商业联盟机制。');
  const group = getPlayerGroup(state);
  const target = state.world.groups[targetGroupId];
  if (!target || target.id === group.id || target.status !== 'active') return failure('目标集团无效。');
  if (
    state.world.alliances.some(
      (alliance) =>
        (alliance.a === group.id && alliance.b === target.id) ||
        (alliance.a === target.id && alliance.b === group.id),
    )
  ) {
    return failure('你们已经处于联盟关系中。');
  }
  const rng = new RNG(`${state.config.basic.seed}:alliance:${state.clock.tick}:${target.id}`);
  const relation = group.relations[target.id] ?? 0;
  const chance = clamp(
    0.18 + relation / 160 + target.cooperation * 0.35 + state.player.prestige / 400,
    0.05,
    0.9,
  );
  if (rng.next() > chance) {
    target.relations[group.id] = clamp((target.relations[group.id] ?? 0) + 3, -100, 100);
    recordAction(state, group, {
      type: 'alliance',
      label: `向${target.name}提出联盟建议`,
      detail: '对方暂时婉拒，但关系有所缓和。',
    });
    return success(`${target.name}暂时婉拒了联盟建议。双方关系略有缓和。`, { accepted: false });
  }
  state.world.alliances.push({
    id: `alliance-${state.world.alliances.length + 1}`,
    a: group.id,
    b: target.id,
    sinceTick: state.clock.tick,
    sinceYear: state.clock.year,
    type: '商业联盟',
    terms: '共享渠道情报，降低第三国市场进入摩擦。',
  });
  group.relations[target.id] = clamp((group.relations[target.id] ?? 0) + 14, -100, 100);
  target.relations[group.id] = clamp((target.relations[group.id] ?? 0) + 14, -100, 100);
  recordCooperation(state, group.id, { target: target.name });
  recordCooperation(state, target.id, { target: group.name });
  recordAction(state, group, {
    type: 'alliance',
    label: `与${target.name}结成商业联盟`,
    detail: '双方共享部分渠道情报，跨境经营摩擦下降。',
  });
  pushEvent(state, {
    type: 'group',
    severity: 'positive',
    headline: `${group.name}与${target.name}达成商业联盟`,
    body: '双方不交换控制权，但会在渠道、采购和第三国市场开发上开展合作。联盟关系将影响未来的竞购与关系网络。',
    tags: ['商业联盟', '玩家行动'],
    groupIds: [group.id, target.id],
  });
  refreshAfterAction(state);
  return success(`已与${target.name}结成商业联盟。`, { accepted: true });
}

export function actionMarkNewsRead(state, { eventId }) {
  const event = state.world.events.find((item) => item.id === eventId);
  if (!event) return failure('找不到这条新闻。');
  event.read = true;
  return success('已读。');
}

export { playerCompanies, checkPlayable };
