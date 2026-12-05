/**
 * 股权、投票权与控制权。
 * ------------------------------------------------------------------
 * 一家公司可以在多个集团之间分配股权：
 * - shares 是经济所有权，决定分红；
 * - voting 是投票权，当前第一版与 shares 相同，但独立存储；
 * - controllingGroupId 是实际控制人（>50% 或收购协议）。
 *
 * 控制方把公司纳入合并经营；少数股权只按持股比例获得分红和估值。
 * 这样“买股份”和“买公司”不再是同一件事。
 */
import { clamp, roundTo } from '../core/format.js';

function normalizeOwner(stake) {
  const shares = clamp(Number(stake?.shares ?? stageOrZero(stake)), 0, 1);
  return {
    shares,
    economic: clamp(Number(stake?.economic ?? shares), 0, 1),
    voting: clamp(Number(stake?.voting ?? shares), 0, 1),
    costBasis: Number(stake?.costBasis ?? 0),
    acquiredTick: Number(stake?.acquiredTick ?? 0),
  };
}

function stageOrZero(stake) {
  return Number(stake ?? 0);
}

function normalizeCompanyOwnership(company) {
  if (!company.ownership || typeof company.ownership !== 'object') {
    company.ownership = {};
  }
  const entries = Object.entries(company.ownership).filter(([, value]) => {
    const shares = typeof value === 'number' ? value : value?.shares;
    return Number.isFinite(shares) && shares > 0;
  });
  if (!entries.length && company.groupId) {
    company.ownership[company.groupId] = normalizeOwner({ shares: 1 });
    entries.push([company.groupId, company.ownership[company.groupId]]);
  }
  const total = entries.reduce((sum, [, value]) => sum + (typeof value === 'number' ? value : value?.shares ?? 0), 0);
  if (total > 0 && Math.abs(total - 1) > 0.001) {
    const normalized = {};
    for (const [groupId, value] of entries) {
      const shares = typeof value === 'number' ? value : value.shares;
      normalized[groupId] = normalizeOwner({ ...(typeof value === 'object' ? value : {}), shares: shares / total });
    }
    company.ownership = normalized;
  } else {
    company.ownership = Object.fromEntries(
      entries.map(([groupId, value]) => [groupId, normalizeOwner(value)]),
    );
  }
  const ranked = Object.entries(company.ownership).sort((a, b) => b[1].voting - a[1].voting);
  if (ranked[0] && (ranked[0][1].voting > 0.5 || !company.controllingGroupId)) {
    company.controllingGroupId = ranked[0][0];
    company.groupId = ranked[0][0];
  }
  company.freeFloat = roundTo(
    Math.max(0, 1 - Object.values(company.ownership).reduce((sum, stake) => sum + stake.shares, 0)),
    4,
  );
}

export function ensureOwnershipState(state) {
  for (const group of Object.values(state.world.groups ?? {})) {
    group.equityHoldings = group.equityHoldings && typeof group.equityHoldings === 'object' ? group.equityHoldings : {};
  }
  for (const company of Object.values(state.world.companies ?? {})) {
    normalizeCompanyOwnership(company);
    company.isPlayerOwned = company.controllingGroupId === state.player?.groupId;
    // 保持 group.companyIds 只包含控制公司。
    for (const group of Object.values(state.world.groups ?? {})) {
      const hasControl = group.companyIds?.includes(company.id);
      if (hasControl && group.id !== company.controllingGroupId) {
        group.companyIds = group.companyIds.filter((id) => id !== company.id);
      }
    }
    const controller = state.world.groups[company.controllingGroupId];
    if (controller && !controller.companyIds.includes(company.id)) controller.companyIds.push(company.id);
    for (const [groupId, stake] of Object.entries(company.ownership)) {
      if (groupId === company.controllingGroupId) continue;
      const group = state.world.groups[groupId];
      if (!group || stake.shares <= 0.0001) continue;
      group.equityHoldings = group.equityHoldings ?? {};
      const existing = group.equityHoldings[company.id];
      group.equityHoldings[company.id] = {
        shares: roundTo(stake.shares, 4),
        costBasis: roundTo(existing?.costBasis ?? 0, 2),
        acquiredTick: existing?.acquiredTick ?? stake.acquiredTick ?? state.clock.tick,
        lastDividend: existing?.lastDividend ?? 0,
      };
    }
    // 清理已经被完全出售的参股记录。
    for (const group of Object.values(state.world.groups ?? {})) {
      if (group.id === company.controllingGroupId) {
        delete group.equityHoldings?.[company.id];
      } else if (!company.ownership[group.id] || company.ownership[group.id].shares <= 0.0001) {
        delete group.equityHoldings?.[company.id];
      }
    }
  }
}

export function ownershipOf(company, groupId) {
  const stake = company?.ownership?.[groupId];
  if (!stake) return 0;
  return typeof stake === 'number' ? stake : stake.shares ?? 0;
}

export function votingOf(company, groupId) {
  const stake = company?.ownership?.[groupId];
  if (!stake || typeof stake === 'number') return ownershipOf(company, groupId);
  return stake.voting ?? stake.shares ?? 0;
}

export function ownershipEntries(company) {
  return Object.entries(company?.ownership ?? {})
    .filter(([, stake]) => (typeof stake === 'number' ? stake : stake.shares) > 0.0001)
    .map(([groupId, stake]) => ({
      groupId,
      shares: typeof stake === 'number' ? stake : stake.shares,
      economic: typeof stake === 'number' ? stake : stake.economic ?? stake.shares,
      voting: typeof stake === 'number' ? stake : stake.voting ?? stake.shares,
      costBasis: typeof stake === 'object' ? stake.costBasis ?? 0 : 0,
      acquiredTick: typeof stake === 'object' ? stake.acquiredTick ?? 0 : 0,
    }))
    .sort((a, b) => b.shares - a.shares);
}

export function controllerShare(company) {
  return ownershipOf(company, company.controllingGroupId ?? company.groupId);
}

export function minorityInterestAmount(state, group, company) {
  if (!company || company.status !== 'active') return 0;
  if (company.controllingGroupId !== group.id) return 0;
  return Math.max(0, 1 - ownershipOf(company, group.id)) * (company.valuation ?? 0);
}

export function portfolioValueForGroup(state, groupId) {
  const group = state.world.groups[groupId];
  if (!group) return 0;
  let value = 0;
  for (const [companyId, holding] of Object.entries(group.equityHoldings ?? {})) {
    const company = state.world.companies[companyId];
    if (!company || company.status !== 'active') continue;
    if (company.controllingGroupId === groupId) continue;
    value += (company.valuation ?? 0) * (holding.shares ?? 0);
  }
  return roundTo(value, 2);
}

export function portfolioDividendIncome(group) {
  const holdings = Object.values(group?.equityHoldings ?? {});
  return roundTo(holdings.reduce((total, holding) => total + (holding.lastDividend ?? 0), 0), 2);
}

export function portfolioStakes(state, groupId) {
  const group = state.world.groups[groupId];
  if (!group) return [];
  return Object.entries(group.equityHoldings ?? {})
    .map(([companyId, holding]) => {
      const company = state.world.companies[companyId];
      if (!company) return null;
      return {
        company,
        shares: holding.shares,
        value: roundTo((company.valuation ?? 0) * holding.shares, 2),
        lastDividend: holding.lastDividend ?? 0,
        controller: company.controllingGroupId !== groupId,
        controllingGroup: state.world.groups[company.controllingGroupId],
      };
    })
    .filter(Boolean);
}

/**
 * 按持股比例分配公司现金分红。控制集团若只持有 60%，只能收到 60%。
 * 返回实际分配总额；free float 的部分视为外部股东领取。
 */
export function distributeCompanyPayout(state, company, amount) {
  const payout = Math.max(0, Number(amount) || 0);
  if (payout <= 0) return 0;
  let distributed = 0;
  for (const stake of ownershipEntries(company)) {
    const group = state.world.groups[stake.groupId];
    if (!group) continue;
    const share = payout * stake.shares;
    group.cash = roundTo((group.cash ?? 0) + share, 2);
    if (stake.groupId !== company.controllingGroupId) {
      group.equityHoldings = group.equityHoldings ?? {};
      group.equityHoldings[company.id] = {
        shares: stake.shares,
        costBasis: group.equityHoldings[company.id]?.costBasis ?? 0,
        acquiredTick: group.equityHoldings[company.id]?.acquiredTick ?? state.clock.tick,
        lastDividend: roundTo(share, 2),
      };
    }
    distributed += share;
  }
  company.lastDividendPaid = roundTo(payout, 2);
  company.lastDividendTick = state.clock.tick;
  state.world.stats.dividendsDistributed = roundTo(
    (state.world.stats.dividendsDistributed ?? 0) + distributed,
    2,
  );
  return roundTo(distributed, 2);
}

export function setFullOwnership(state, company, groupId) {
  for (const group of Object.values(state.world.groups)) {
    if (group.equityHoldings) delete group.equityHoldings[company.id];
  }
  company.ownership = {
    [groupId]: normalizeOwner({ shares: 1, acquiredTick: state.clock.tick }),
  };
  company.controllingGroupId = groupId;
  company.groupId = groupId;
  company.isPlayerOwned = groupId === state.player?.groupId;
  company.freeFloat = 0;
}

/**
 * 出售少数股权：卖方保留控制权。返回实际成交比例。
 */
export function transferMinorityStake(state, company, fromGroupId, toGroupId, shares, costBasis = 0) {
  const source = company.ownership?.[fromGroupId];
  if (!source) return 0;
  const currentFrom = typeof source === 'number' ? source : source.shares;
  const currentTo = ownershipOf(company, toGroupId);
  const transfer = clamp(
    Math.min(Number(shares) || 0, currentFrom, 0.4999 - currentTo),
    0,
    0.4999,
  );
  if (transfer <= 0.0001) return 0;
  company.ownership[fromGroupId] = normalizeOwner({
    ...(typeof source === 'object' ? source : {}),
    shares: currentFrom - transfer,
  });
  const targetStake = company.ownership[toGroupId];
  company.ownership[toGroupId] = normalizeOwner({
    ...(typeof targetStake === 'object' ? targetStake : {}),
    shares: currentTo + transfer,
    costBasis: (typeof targetStake === 'object' ? targetStake.costBasis ?? 0 : 0) + costBasis,
    acquiredTick: state.clock.tick,
  });
  if (company.ownership[fromGroupId].shares <= 0.0001) delete company.ownership[fromGroupId];
  const buyer = state.world.groups[toGroupId];
  if (buyer) {
    buyer.equityHoldings = buyer.equityHoldings ?? {};
    buyer.equityHoldings[company.id] = {
      shares: roundTo(currentTo + transfer, 4),
      costBasis: roundTo((buyer.equityHoldings[company.id]?.costBasis ?? 0) + costBasis, 2),
      acquiredTick: buyer.equityHoldings[company.id]?.acquiredTick ?? state.clock.tick,
      lastDividend: buyer.equityHoldings[company.id]?.lastDividend ?? 0,
    };
  }
  const seller = state.world.groups[fromGroupId];
  if (seller?.equityHoldings?.[company.id]) {
    seller.equityHoldings[company.id].shares = roundTo(currentFrom - transfer, 4);
  }
  return roundTo(transfer, 4);
}

/**
 * 控制权转移。控制方保留 minorityShares 的少数股权，买方取得控制权。
 */
export function transferControl(state, company, sellerGroupId, buyerGroupId, buyerShares) {
  const sellerShare = ownershipOf(company, sellerGroupId);
  const existingBuyer = ownershipOf(company, buyerGroupId);
  const targetShares = clamp(buyerShares, 0.5, 0.95);
  const additional = Math.max(0, targetShares - existingBuyer);
  const transfer = Math.min(additional, sellerShare);
  company.ownership[sellerGroupId] = normalizeOwner({
    ...(typeof company.ownership[sellerGroupId] === 'object' ? company.ownership[sellerGroupId] : {}),
    shares: Math.max(0, sellerShare - transfer),
  });
  company.ownership[buyerGroupId] = normalizeOwner({
    ...(typeof company.ownership[buyerGroupId] === 'object' ? company.ownership[buyerGroupId] : {}),
    shares: existingBuyer + transfer,
    acquiredTick: state.clock.tick,
  });
  if (company.ownership[sellerGroupId].shares <= 0.0001) delete company.ownership[sellerGroupId];
  if (company.ownership[sellerGroupId]) {
    const seller = state.world.groups[sellerGroupId];
    if (seller) {
      seller.equityHoldings = seller.equityHoldings ?? {};
      seller.equityHoldings[company.id] = {
        shares: company.ownership[sellerGroupId].shares,
        costBasis: seller.equityHoldings[company.id]?.costBasis ?? 0,
        acquiredTick: seller.equityHoldings[company.id]?.acquiredTick ?? state.clock.tick,
        lastDividend: seller.equityHoldings[company.id]?.lastDividend ?? 0,
      };
    }
  } else {
    delete state.world.groups[sellerGroupId]?.equityHoldings?.[company.id];
  }
  const sellerGroup = state.world.groups[sellerGroupId];
  if (sellerGroup) sellerGroup.companyIds = sellerGroup.companyIds.filter((id) => id !== company.id);
  const buyerGroup = state.world.groups[buyerGroupId];
  if (buyerGroup) {
    buyerGroup.companyIds = buyerGroup.companyIds ?? [];
    if (!buyerGroup.companyIds.includes(company.id)) buyerGroup.companyIds.push(company.id);
    if (buyerGroup.equityHoldings) delete buyerGroup.equityHoldings[company.id];
  }
  company.controllingGroupId = buyerGroupId;
  company.groupId = buyerGroupId;
  company.isPlayerOwned = buyerGroupId === state.player?.groupId;
  company.controlChangedTick = state.clock.tick;
  return {
    sellerRetained: roundTo(ownershipOf(company, sellerGroupId), 4),
    buyerShares: roundTo(ownershipOf(company, buyerGroupId), 4),
  };
}

export function ownershipSummary(state, company) {
  return ownershipEntries(company).map((stake) => {
    const group = state.world.groups[stake.groupId];
    return {
      ...stake,
      group,
      isController: stake.groupId === company.controllingGroupId,
      economicValue: roundTo((company.valuation ?? 0) * stake.shares, 2),
      votingShare: stake.voting,
      dividendShare: stake.economic,
    };
  });
}

export function companyFairValue(company) {
  const equity = Math.max(0, company.equity ?? 0);
  const earnings = Math.max(0, company.ttm?.annualizedProfit ?? 0) * 5.2;
  return roundTo(Math.max(equity * 0.75, equity + earnings * 0.35), 2);
}
