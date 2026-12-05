/**
 * 国债与企业债（第一版：国债二级市场）。
 * ------------------------------------------------------------------
 * 债券为固定面值、固定票息、到期还本。价格随基准利率与信用利差
 * 反向波动；玩家可以在资本页买入/卖出，持有到期获得本金。
 * 本阶段不实现公司债发行、回购与违约重组。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

const FACE = 1;
const MATURITY_MONTHS = 24;

function bondKey(countryId) {
  return `bond-gov-${countryId}`;
}

export function ensureBonds(state) {
  state.world.bonds = Array.isArray(state.world.bonds) ? state.world.bonds : [];
  if (!state.world.bondSeq) state.world.bondSeq = 0;
  for (const country of COUNTRIES) {
    const key = bondKey(country.id);
    for (const expired of state.world.bonds.filter(
      (item) => item.countryId === country.id && item.status === 'active' && item.maturityTick <= state.clock.tick,
    )) {
      expired.status = 'matured';
    }
    const activeForCountry = state.world.bonds.filter(
      (item) =>
        item.countryId === country.id &&
        item.issuerType === 'government' &&
        item.status === 'active',
    );
    for (const duplicate of activeForCountry.slice(1)) duplicate.status = 'duplicate';
    let bond = activeForCountry[0];
    if (!bond) {
      state.world.bondSeq += 1;
      const macro = state.world.countries[country.id];
      bond = {
        id: state.world.bondSeq === 1 ? key : `${key}-${state.world.bondSeq}`,
        issuerType: 'government',
        issuerId: country.id,
        issuerName: `${country.name}财政部`,
        countryId: country.id,
        faceValue: FACE,
        couponRate: roundTo((macro?.policyRate ?? 0.05) + 0.008, 5),
        issueTick: state.clock.tick,
        maturityTick: state.clock.tick + MATURITY_MONTHS * 30,
        maturityMonths: MATURITY_MONTHS,
        status: 'active',
        price: 100,
        marketYield: roundTo((macro?.policyRate ?? 0.05) + 0.008, 5),
        rating: country.id === 'houhu' || country.id === 'yingjili' ? 'AA' : 'A',
        history: [],
      };
      state.world.bonds.push(bond);
    }
  }
  if (!Array.isArray(state.player?.holdings?.bonds)) {
    if (state.player) {
      state.player.holdings = state.player.holdings ?? {};
      state.player.holdings.bonds = [];
    }
  }
  return state.world.bonds;
}

export function updateBondMarketMonth(state) {
  ensureBonds(state);
  const macro = state.world.macro ?? {};
  for (const bond of state.world.bonds) {
    if (bond.status !== 'active') continue;
    const country = state.world.countries[bond.countryId];
    if (!country) continue;
    const benchmark = country.policyRate + 0.006;
    const termPremium = 0.004;
    const creditSpread = bond.rating === 'AA' ? 0.003 : 0.008;
    bond.marketYield = roundTo(
      clamp(benchmark + termPremium + creditSpread + (macro.creditStress ?? 0.15) * 0.012, 0.005, 0.3),
      5,
    );
    const duration = Math.max(0, (bond.maturityTick - state.clock.tick) / 30) / 12;
    const price = 100 * (1 + (bond.couponRate - bond.marketYield) * duration);
    bond.price = roundTo(clamp(price, 82, 118), 3);
    bond.history.push({ tick: state.clock.tick, price: bond.price, yield: bond.marketYield });
    if (bond.history.length > 36) bond.history.shift();
  }
}

export function updateBondHoldingsMonth(state) {
  const holdings = state.player?.holdings?.bonds;
  if (!Array.isArray(holdings) || !holdings.length) return { coupons: 0, matured: 0 };
  const group = state.world.groups[state.player.groupId];
  if (!group) return { coupons: 0, matured: 0 };
  let coupons = 0;
  let matured = 0;
  for (let index = holdings.length - 1; index >= 0; index -= 1) {
    const holding = holdings[index];
    const bond = state.world.bonds.find((item) => item.id === holding.bondId);
    if (!bond) {
      holding.status = 'missing';
      continue;
    }
    const coupon = (holding.faceValue * bond.couponRate) / 12;
    holding.lastCoupon = roundTo(coupon, 3);
    holding.couponIncome = roundTo((holding.couponIncome ?? 0) + coupon, 3);
    group.cash = roundTo((group.cash ?? 0) + coupon, 3);
    coupons += coupon;
    if (state.clock.tick >= bond.maturityTick) {
      group.cash = roundTo((group.cash ?? 0) + holding.faceValue, 2);
      holding.status = 'matured';
      holding.maturedTick = state.clock.tick;
      matured += holding.faceValue;
      holdings.splice(index, 1);
      pushEvent(state, {
        type: 'finance',
        severity: 'positive',
        headline: `${bond.issuerName}国债到期兑付`,
        body: `持有面值 ${holding.faceValue.toFixed(2)}M¤ 的国债到期，本金已退回集团现金。累计票息 ${holding.couponIncome.toFixed(2)}M¤。`,
        tags: ['国债', '到期兑付'],
        groupIds: [group.id],
        countryIds: [bond.countryId],
      });
    }
  }
  return { coupons: roundTo(coupons, 2), matured: roundTo(matured, 2) };
}

export function bondValueForGroup(state, groupId) {
  if (groupId !== state.player?.groupId) return 0;
  return roundTo(
    (state.player.holdings?.bonds ?? []).reduce((total, holding) => {
      const bond = state.world.bonds.find((item) => item.id === holding.bondId);
      if (!bond) return total;
      return total + (holding.faceValue * (bond.price ?? 100)) / 100;
    }, 0),
    2,
  );
}

export function bondCouponIncomeForGroup(state, groupId) {
  if (groupId !== state.player?.groupId) return 0;
  return roundTo(
    (state.player.holdings?.bonds ?? []).reduce((total, holding) => total + (holding.lastCoupon ?? 0), 0),
    2,
  );
}

export function buyBond(state, { bondId, faceValue }) {
  ensureBonds(state);
  const group = state.world.groups[state.player?.groupId];
  const bond = state.world.bonds.find((item) => item.id === bondId && item.status === 'active');
  if (!group || !bond) return { ok: false, message: '债券不存在。' };
  if (bond.maturityTick <= state.clock.tick + 30) return { ok: false, message: '该债券即将到期，暂不开放买入。' };
  const face = roundTo(Number(faceValue), 2);
  if (!Number.isFinite(face) || face < 2) return { ok: false, message: '单笔债券投资至少 2M¤。' };
  const price = (face * (bond.price ?? 100)) / 100;
  if (price > (group.cash ?? 0)) return { ok: false, message: '现金不足。' };
  group.cash = roundTo(group.cash - price, 2);
  state.player.holdings.bonds = state.player.holdings.bonds ?? [];
  state.player.holdings.bonds.push({
    id: `bond-holding-${state.clock.tick}-${state.player.holdings.bonds.length + 1}`,
    bondId: bond.id,
    issuerName: bond.issuerName,
    countryId: bond.countryId,
    faceValue: face,
    purchasePrice: roundTo(price, 2),
    purchaseTick: state.clock.tick,
    couponRate: bond.couponRate,
    maturityTick: bond.maturityTick,
    lastCoupon: 0,
    couponIncome: 0,
    status: 'active',
  });
  state.world.stats.bondInvestments = (state.world.stats.bondInvestments ?? 0) + 1;
  return {
    ok: true,
    holding: state.player.holdings.bonds.at(-1),
    price: roundTo(price, 2),
    message: `买入 ${bond.issuerName}国债 ${face.toFixed(2)}M¤ 面值，支付 ${price.toFixed(2)}M¤。`,
  };
}

export function sellBond(state, { holdingId, faceValue }) {
  const holdings = state.player?.holdings?.bonds ?? [];
  const index = holdings.findIndex((item) => item.id === holdingId);
  if (index < 0) return { ok: false, message: '找不到这项债券持仓。' };
  const holding = holdings[index];
  const bond = state.world.bonds.find((item) => item.id === holding.bondId);
  const group = state.world.groups[state.player.groupId];
  if (!bond || !group) return { ok: false, message: '债券或集团不存在。' };
  const face = Math.min(holding.faceValue, roundTo(Number(faceValue) || holding.faceValue, 2));
  const proceeds = (face * (bond.price ?? 100)) / 100 * 0.997;
  holding.faceValue = roundTo(holding.faceValue - face, 2);
  group.cash = roundTo(group.cash + proceeds, 2);
  if (holding.faceValue <= 0.01) holdings.splice(index, 1);
  state.world.stats.bondSales = (state.world.stats.bondSales ?? 0) + 1;
  return { ok: true, proceeds: roundTo(proceeds, 2), message: `卖出 ${face.toFixed(2)}M¤ 面值，回笼 ${proceeds.toFixed(2)}M¤。` };
}

export function bondList(state) {
  ensureBonds(state);
  return state.world.bonds
    .filter((bond) => bond.status === 'active' && bond.maturityTick > state.clock.tick)
    .map((bond) => ({ ...bond }));
}
