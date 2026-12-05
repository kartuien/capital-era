/**
 * 银行、信用与企业/集团贷款。
 * ------------------------------------------------------------------
 * 设计取舍：
 * - 贷款利息计入损益；本金偿还是资产负债表现金流，不重复计入费用。
 * - 第一阶段遗留的负债继续作为“其他有息负债”，与新增银行贷款分开定价。
 * - 公司/集团现金同时是银行体系中的企业存款，存款利率计入集团财务收益。
 * - 违约不瞬间清空实体，而是先进入逾期、下调评级，最终由破产系统接管。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import { BANKING_CONFIG, COUNTRY_INSTITUTIONS } from '../data/economy.js';
import { ruleEnabled } from '../data/settings.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

function institution(countryId) {
  return COUNTRY_INSTITUTIONS[countryId] ?? COUNTRY_INSTITUTIONS.tangyuan;
}

function ensureLoans(state) {
  if (!Array.isArray(state.world.loans)) state.world.loans = [];
  return state.world.loans;
}

export function ownerOf(state, ownerType, ownerId) {
  if (ownerType === 'group') return state.world.groups[ownerId] ?? null;
  return state.world.companies[ownerId] ?? null;
}

export function ownerDebt(state, ownerType, ownerId) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return 0;
  return ownerType === 'group' ? owner.debt ?? 0 : owner.liabilities ?? 0;
}

export function trackedLoans(state, ownerType, ownerId) {
  return ensureLoans(state).filter(
    (loan) => loan.ownerType === ownerType && loan.ownerId === ownerId && loan.status !== 'closed' && loan.status !== 'defaulted',
  );
}

export function trackedPrincipal(state, ownerType, ownerId) {
  return trackedLoans(state, ownerType, ownerId).reduce((total, loan) => total + loan.balance, 0);
}

export function legacyDebt(state, ownerType, ownerId) {
  return Math.max(0, ownerDebt(state, ownerType, ownerId) - trackedPrincipal(state, ownerType, ownerId));
}

function ratingForScore(score) {
  return BANKING_CONFIG.ratingGrades.find((rating) => score >= rating.minScore) ?? BANKING_CONFIG.ratingGrades.at(-1);
}

function legacyRate(state, ownerType, ownerId) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return 0.08;
  const countryId = ownerType === 'group' ? owner.countryId : owner.countryId;
  const country = state.world.countries[countryId];
  const base = country?.policyRate ?? 0.06;
  if (ownerType === 'group') return base + 0.012;
  const equityRatio = (owner.equity ?? 0) / Math.max(1, owner.assets ?? 0);
  return base + 0.018 + Math.max(0, 0.4 - equityRatio) * 0.08;
}

export function interestDueForOwner(state, ownerType, ownerId) {
  const legacy = legacyDebt(state, ownerType, ownerId);
  const tracked = trackedLoans(state, ownerType, ownerId);
  const legacyInterest = (legacy * legacyRate(state, ownerType, ownerId)) / 12;
  const trackedInterest = tracked.reduce((total, loan) => total + (loan.balance * loan.annualRate) / 12, 0);
  return roundTo(legacyInterest + trackedInterest, 4);
}

export function effectiveInterestRate(state, ownerType, ownerId) {
  const debt = ownerDebt(state, ownerType, ownerId);
  if (debt <= 0) return 0;
  return roundTo((interestDueForOwner(state, ownerType, ownerId) * 12) / debt, 5);
}

/**
 * 信用评分不是单一负债率，而是偿债、流动性、盈利、规模与治理的综合。
 */
export function creditScore(state, ownerType, ownerId) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return 0;
  const countryId = owner.countryId;
  const country = state.world.countries[countryId];
  const isGroup = ownerType === 'group';
  const value = isGroup ? owner.valuation ?? 0 : owner.assets ?? 0;
  const debt = isGroup ? owner.debt ?? 0 : owner.liabilities ?? 0;
  const cash = isGroup ? owner.cash ?? 0 : owner.cash ?? 0;
  const profit = isGroup ? owner.monthly?.profit ?? 0 : owner.monthly?.profit ?? 0;
  const interest = Math.max(0.01, interestDueForOwner(state, ownerType, ownerId));
  const leverage = debt / Math.max(1, value);
  const liquidity = cash / Math.max(1, debt);
  const coverage = profit / interest;
  const margin = isGroup ? owner.monthly?.margin ?? 0 : owner.monthly?.margin ?? 0;
  const management = isGroup ? (owner.managementQuality ?? 60) / 100 : (owner.manager?.overall ?? 0.5);
  const countryRisk =
    1 -
    ((state.world.macro?.creditStress ?? 0.15) * 0.35 + (1 - (country?.stability ?? 60) / 100) * 0.3);
  const score =
    0.58 -
    leverage * 0.38 +
    clamp(liquidity, 0, 0.7) * 0.14 +
    clamp(coverage / 5, -0.5, 0.35) * 0.16 +
    clamp(margin, -0.15, 0.25) * 0.28 +
    clamp(management, 0, 1) * 0.09 +
    countryRisk * 0.08;
  return roundTo(clamp(score, 0.03, 1), 4);
}

export function creditRating(state, ownerType, ownerId) {
  const score = creditScore(state, ownerType, ownerId);
  return { score, ...ratingForScore(score) };
}

export function lendingBaseRate(state, countryId) {
  const country = state.world.countries[countryId];
  if (!country) return 0.07;
  return roundTo(
    clamp(country.policyRate + (country.lendingSpread ?? 0.02) + (state.world.macro?.creditStress ?? 0.15) * 0.025, 0.015, 0.3),
    5,
  );
}

export function quoteLoan(state, ownerType, ownerId, amount, termMonths = 36) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return null;
  const countryId = owner.countryId;
  const rating = creditRating(state, ownerType, ownerId);
  const base = lendingBaseRate(state, countryId);
  const termPremium = BANKING_CONFIG.termPremium[termMonths] ?? 0.006;
  const annualRate = roundTo(clamp(base + rating.spread + termPremium, 0.018, 0.35), 5);
  const numericAmount = Math.max(0, Number(amount) || 0);
  const monthlyRate = annualRate / 12;
  const payment =
    numericAmount > 0 && monthlyRate > 0
      ? (numericAmount * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths))
      : numericAmount / Math.max(1, termMonths);
  const totalPayment = payment * termMonths;
  return {
    amount: roundTo(numericAmount, 2),
    termMonths,
    annualRate,
    monthlyPayment: roundTo(payment, 4),
    totalInterest: roundTo(totalPayment - numericAmount, 2),
    totalPayment: roundTo(totalPayment, 2),
    rating: rating.id,
    score: rating.score,
  };
}

function countryCreditFactor(state, countryId) {
  const country = state.world.countries[countryId];
  if (!country) return 0.7;
  const institutionData = institution(countryId);
  const macro = state.world.macro ?? {};
  return clamp(
    (country.bankLiquidity ?? institutionData.bankLiquidity) *
      (0.78 - (macro.creditStress ?? 0.15) * 0.45) *
      (0.82 + (country.stability ?? 60) / 300),
    0.18,
    1.2,
  );
}

export function borrowingCapacity(state, ownerType, ownerId) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return 0;
  const countryId = owner.countryId;
  const isGroup = ownerType === 'group';
  const rating = creditRating(state, ownerType, ownerId);
  const leverage = isGroup
    ? ruleEnabled(state, 'advancedFinance')
      ? BANKING_CONFIG.leverageAdvanced
      : BANKING_CONFIG.leverageBase
    : 0.62;
  const value = isGroup ? owner.valuation ?? 0 : Math.max(owner.assets ?? 0, owner.capacity * 7);
  const debt = isGroup ? owner.debt ?? 0 : owner.liabilities ?? 0;
  const creditFactor = countryCreditFactor(state, countryId);
  const ratingFactor = 0.42 + rating.score * 0.72;
  return roundTo(Math.max(0, value * leverage * creditFactor * ratingFactor - debt), 2);
}

export function loanTermOptions(state, ownerType, ownerId, amount) {
  return BANKING_CONFIG.terms.map((term) => ({
    term,
    ...quoteLoan(state, ownerType, ownerId, amount, term),
  }));
}

export function issueLoan(state, { ownerType, ownerId, amount, termMonths = 36, purpose = '经营融资' }) {
  if (!ruleEnabled(state, 'bankLoans')) {
    return { ok: false, message: '本局未开启银行贷款机制。' };
  }
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return { ok: false, message: '借款主体不存在。' };
  const numericAmount = roundTo(Number(amount), 2);
  if (!Number.isFinite(numericAmount) || numericAmount < 1) {
    return { ok: false, message: '单笔贷款至少为 1M¤。' };
  }
  const capacity = borrowingCapacity(state, ownerType, ownerId);
  if (numericAmount > capacity) {
    return { ok: false, message: `信用额度不足，当前最多可新增 ${formatMoney(capacity)}。` };
  }
  const term = BANKING_CONFIG.terms.includes(Number(termMonths)) ? Number(termMonths) : 36;
  const quote = quoteLoan(state, ownerType, ownerId, numericAmount, term);
  if (!quote) return { ok: false, message: '无法生成贷款报价。' };
  const id = `loan-${state.world.loans.length + 1}-${state.clock.tick}`;
  const loan = {
    id,
    ownerType,
    ownerId,
    lenderCountryId: owner.countryId,
    principal: numericAmount,
    balance: numericAmount,
    annualRate: quote.annualRate,
    termMonths: term,
    remainingMonths: term,
    monthlyPayment: quote.monthlyPayment,
    ratingAtIssue: quote.rating,
    originatedTick: state.clock.tick,
    purpose,
    status: 'active',
    missedPayments: 0,
    history: [],
  };
  ensureLoans(state).push(loan);
  if (ownerType === 'group') {
    owner.debt = roundTo((owner.debt ?? 0) + numericAmount, 2);
    owner.cash = roundTo((owner.cash ?? 0) + numericAmount, 2);
  } else {
    owner.liabilities = roundTo((owner.liabilities ?? 0) + numericAmount, 2);
    owner.cash = roundTo((owner.cash ?? 0) + numericAmount, 2);
  }
  state.world.stats.loansIssued = (state.world.stats.loansIssued ?? 0) + 1;
  const country = state.world.countries[owner.countryId];
  if (country?.banking) {
    country.banking.corporateLoans = roundTo((country.banking.corporateLoans ?? 0) + numericAmount, 2);
    country.banking.creditSupply = roundTo(Math.max(0, (country.banking.creditSupply ?? 0) - numericAmount), 2);
  }
  pushEvent(state, {
    type: 'finance',
    severity: 'neutral',
    headline: `${ownerType === 'group' ? owner.name : owner.name}获得 ${formatMoney(numericAmount)} 银行贷款`,
    body: `期限 ${term} 个月，年化利率 ${(quote.annualRate * 100).toFixed(2)}%，信用评级 ${quote.rating}。贷款用途：${purpose}。`,
    tags: ['银行贷款', '融资', quote.rating],
    groupIds: [ownerType === 'group' ? owner.id : owner.groupId].filter(Boolean),
    companyIds: ownerType === 'company' ? [owner.id] : [],
    countryIds: [owner.countryId],
  });
  return { ok: true, loan, quote, message: `已获得 ${formatMoney(numericAmount)} 贷款，期限 ${term} 个月。` };
}

function deductPrincipal(ownerType, owner, amount) {
  if (ownerType === 'group') {
    owner.debt = roundTo(Math.max(0, (owner.debt ?? 0) - amount), 2);
    owner.cash = roundTo((owner.cash ?? 0) - amount, 2);
  } else {
    owner.liabilities = roundTo(Math.max(0, (owner.liabilities ?? 0) - amount), 2);
    owner.cash = roundTo((owner.cash ?? 0) - amount, 2);
  }
}

export function serviceBankLoansMonth(state) {
  const loans = ensureLoans(state);
  const defaults = [];
  const lates = [];
  for (const loan of loans) {
    if (loan.status === 'closed' || loan.status === 'defaulted') continue;
    if (loan.remainingMonths <= 0 || loan.balance <= 0.02) {
      loan.status = 'closed';
      continue;
    }
    const owner = ownerOf(state, loan.ownerType, loan.ownerId);
    if (!owner) {
      loan.status = 'defaulted';
      continue;
    }
    const interest = (loan.balance * loan.annualRate) / 12;
    const scheduledPrincipal = Math.max(0, loan.monthlyPayment - interest);
    const principal = Math.min(loan.balance, scheduledPrincipal);
    if ((owner.cash ?? 0) >= principal) {
      deductPrincipal(loan.ownerType, owner, principal);
      loan.balance = roundTo(Math.max(0, loan.balance - principal), 2);
      loan.remainingMonths -= 1;
      loan.missedPayments = 0;
      loan.status = 'active';
      loan.lastPayment = { tick: state.clock.tick, principal: roundTo(principal, 2), interest: roundTo(interest, 2) };
    } else {
      loan.missedPayments = (loan.missedPayments ?? 0) + 1;
      loan.status = loan.missedPayments >= BANKING_CONFIG.defaultMissedPayments ? 'defaulted' : 'late';
      loan.lastPayment = { tick: state.clock.tick, principal: 0, interest: roundTo(interest, 2), missed: true };
      if (loan.status === 'defaulted') {
        defaults.push(loan);
        state.world.stats.defaults = (state.world.stats.defaults ?? 0) + 1;
        if (loan.ownerType === 'company') owner.distressed = true;
      } else {
        lates.push(loan);
      }
    }
    loan.history.push({ tick: state.clock.tick, balance: loan.balance, status: loan.status });
    if (loan.history.length > 24) loan.history.shift();
  }
  for (const loan of defaults) {
    const owner = ownerOf(state, loan.ownerType, loan.ownerId);
    pushEvent(state, {
      type: 'finance',
      severity: 'negative',
      headline: `${owner?.name ?? '借款企业'}发生贷款违约`,
      body: `连续 ${BANKING_CONFIG.defaultMissedPayments} 期未能支付本金。银行已下调信用评级，债务进入重组程序。`,
      tags: ['贷款违约', '信用风险'],
      groupIds: [loan.ownerType === 'group' ? loan.ownerId : owner?.groupId].filter(Boolean),
      companyIds: loan.ownerType === 'company' ? [loan.ownerId] : [],
      countryIds: [owner?.countryId].filter(Boolean),
    });
  }
  for (const loan of lates) {
    const owner = ownerOf(state, loan.ownerType, loan.ownerId);
    if (loan.missedPayments === 1) {
      pushEvent(state, {
        type: 'finance',
        severity: 'warning',
        headline: `${owner?.name ?? '借款企业'}贷款本息逾期`,
        body: `本期应还本金未能足额支付。若连续 ${BANKING_CONFIG.defaultMissedPayments} 期违约，银行将启动违约处理。`,
        tags: ['贷款逾期'],
        groupIds: [loan.ownerType === 'group' ? loan.ownerId : owner?.groupId].filter(Boolean),
      });
    }
  }
  if (state.world.creditMarket) {
    state.world.creditMarket.lastUpdatedTick = state.clock.tick;
    state.world.creditMarket.activeLoans = loans.filter((loan) => loan.status === 'active' || loan.status === 'late').length;
    state.world.creditMarket.lateLoans = lates.length;
    state.world.creditMarket.defaultedLoans = loans.filter((loan) => loan.status === 'defaulted').length;
  }
  return { defaults, lates };
}

export function refreshCreditRatings(state) {
  for (const company of Object.values(state.world.companies)) {
    if (company.status !== 'active') continue;
    const rating = creditRating(state, 'company', company.id);
    company.credit = {
      ...company.credit,
      rating: rating.id,
      score: rating.score,
      spread: rating.spread,
      lastReviewTick: state.clock.tick,
    };
  }
  for (const group of Object.values(state.world.groups)) {
    if (group.status !== 'active') continue;
    const rating = creditRating(state, 'group', group.id);
    group.credit = {
      ...group.credit,
      rating: rating.id,
      score: rating.score,
      spread: rating.spread,
      lastReviewTick: state.clock.tick,
    };
  }
}

export function repayDebt(state, { ownerType, ownerId, amount }) {
  const owner = ownerOf(state, ownerType, ownerId);
  if (!owner) return { ok: false, message: '还款主体不存在。' };
  const numeric = roundTo(Number(amount), 2);
  if (!Number.isFinite(numeric) || numeric < 1) return { ok: false, message: '单次还款至少为 1M¤。' };
  if (numeric > (owner.cash ?? 0)) return { ok: false, message: '现金不足。' };
  const loans = trackedLoans(state, ownerType, ownerId).sort((a, b) => b.annualRate - a.annualRate);
  let remaining = numeric;
  for (const loan of loans) {
    if (remaining <= 0) break;
    const pay = Math.min(remaining, loan.balance);
    loan.balance = roundTo(loan.balance - pay, 2);
    owner.cash = roundTo(owner.cash - pay, 2);
    if (ownerType === 'group') owner.debt = roundTo(Math.max(0, owner.debt - pay), 2);
    else owner.liabilities = roundTo(Math.max(0, owner.liabilities - pay), 2);
    remaining = roundTo(remaining - pay, 2);
    if (loan.balance <= 0.02) loan.status = 'closed';
  }
  if (remaining > 0) {
    const legacy = Math.min(remaining, legacyDebt(state, ownerType, ownerId));
    owner.cash = roundTo(owner.cash - legacy, 2);
    if (ownerType === 'group') owner.debt = roundTo(Math.max(0, owner.debt - legacy), 2);
    else owner.liabilities = roundTo(Math.max(0, owner.liabilities - legacy), 2);
    remaining = roundTo(remaining - legacy, 2);
  }
  return { ok: true, paid: roundTo(numeric - remaining, 2), unapplied: remaining };
}

export function updateBankingAggregates(state) {
  for (const country of Object.values(state.world.countries)) {
    if (!country.banking) continue;
    let deposits = 0;
    let loans = 0;
    for (const group of Object.values(state.world.groups)) {
      if (group.countryId === country.id) deposits += Math.max(0, group.cash ?? 0);
    }
    for (const company of Object.values(state.world.companies)) {
      if (company.status !== 'active') continue;
      if (company.countryId === country.id) deposits += Math.max(0, company.cash ?? 0);
      for (const loan of trackedLoans(state, 'company', company.id)) {
        if (loan.lenderCountryId === country.id) loans += loan.balance;
      }
    }
    for (const group of Object.values(state.world.groups)) {
      for (const loan of trackedLoans(state, 'group', group.id)) {
        if (loan.lenderCountryId === country.id) loans += loan.balance;
      }
    }
    country.banking.deposits = roundTo(deposits, 2);
    country.banking.corporateLoans = roundTo(loans, 2);
    country.banking.depositRate = roundTo(
      clamp(country.policyRate * 0.45 + (institution(country.id).depositRate ?? 0.02) * 0.55, 0.002, 0.12),
      5,
    );
    country.banking.lendingRate = roundTo(lendingBaseRate(state, country.id), 5);
    country.banking.creditSupply = roundTo(
      Math.max(0, country.gdp * 1000 * 0.22 * (country.bankLiquidity ?? 1) - loans),
      2,
    );
    country.banking.nplRatio = roundTo(
      clamp(
        0.018 +
          ensureLoans(state).filter((loan) => loan.lenderCountryId === country.id && loan.status === 'defaulted').length *
            0.008,
        0.005,
        0.22,
      ),
      4,
    );
  }
  const countries = Object.values(state.world.countries);
  const totalDeposits = countries.reduce((total, country) => total + (country.banking?.deposits ?? 0), 0);
  const totalLoans = countries.reduce((total, country) => total + (country.banking?.corporateLoans ?? 0), 0);
  const avgRate =
    countries.reduce((total, country) => total + (country.banking?.lendingRate ?? 0.06), 0) /
    Math.max(1, countries.length);
  state.world.creditMarket = {
    ...(state.world.creditMarket ?? {}),
    totalDeposits: roundTo(totalDeposits, 2),
    totalLoans: roundTo(totalLoans, 2),
    averageLendingRate: roundTo(avgRate, 5),
    liquidity: roundTo(totalDeposits / Math.max(1, totalLoans), 3),
    lastUpdatedTick: state.clock.tick,
  };
}

export function bankingOverview(state) {
  const player = state.player;
  const group = state.world.groups[player?.groupId];
  if (!group) return null;
  const tracked = trackedLoans(state, 'group', group.id);
  return {
    group,
    rating: creditRating(state, 'group', group.id),
    capacity: borrowingCapacity(state, 'group', group.id),
    totalDebt: group.debt ?? 0,
    tracked,
    legacy: legacyDebt(state, 'group', group.id),
    interestRate: effectiveInterestRate(state, 'group', group.id),
    monthlyInterest: interestDueForOwner(state, 'group', group.id),
    loans: tracked.map((loan) => ({ ...loan })),
  };
}
