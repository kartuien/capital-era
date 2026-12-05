/**
 * 集团财务、估值、宏观价格与资本市场。
 * ------------------------------------------------------------------
 * 公司是一级经营实体，集团是一级资本实体：
 * - 公司利润先缴税、留成，再按分红政策把现金上缴集团。
 * - 集团承担总部管理费用与集团层面债务利息。
 * - 集团估值 = 旗下公司股权价值 + 集团现金 + 物业资产 - 集团负债。
 */
import { COUNTRIES } from '../data/countries.js';
import { INDUSTRY_BY_ID, INDUSTRIES } from '../data/industries.js';
import { START_BY_ID, DIFFICULTY_BY_ID, ruleEnabled } from '../data/settings.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';
import { DAYS_PER_YEAR } from '../core/date.js';
import { liquidateCompany, pushEvent } from './events.js';
import { futuresPortfolioValue } from './futures.js';
import { updateAchievements } from './achievements.js';
import { effectiveInterestRate, interestDueForOwner } from './banking.js';
import { recordTaxRevenue } from './fiscal.js';
import { bondCouponIncomeForGroup, bondValueForGroup } from './bonds.js';
import { tradingValueForGroup } from './trading.js';
import {
  distributeCompanyPayout,
  minorityInterestAmount,
  ownershipOf,
  portfolioDividendIncome,
  portfolioValueForGroup,
} from './equity.js';
import { refreshGroupManagement } from './management.js';

const HISTORY_LIMIT = 180;

function safeDivide(numerator, denominator, fallback = 0) {
  return denominator > 0 ? numerator / denominator : fallback;
}

function marketCapBase(state) {
  if (!state.world.indices.baseMarketCap) {
    state.world.indices.baseMarketCap =
      Object.values(state.world.groups).reduce((total, group) => total + Math.max(0, group.valuation), 0) || 1;
  }
  return state.world.indices.baseMarketCap;
}

export function annualizedCompanyProfit(company) {
  if (company.ttm?.annualizedProfit !== undefined) return company.ttm.annualizedProfit;
  return (company.monthly?.profit ?? 0) * 12;
}

export function annualizedCompanyRevenue(company) {
  if (company.ttm?.annualizedRevenue !== undefined) return company.ttm.annualizedRevenue;
  return (company.monthly?.revenue ?? 0) * 12;
}

export function companyValuation(state, company) {
  const industry = INDUSTRY_BY_ID[company.industryId];
  if (!industry) return Math.max(0, company.equity ?? 0);
  const revenue = annualizedCompanyRevenue(company);
  const profit = annualizedCompanyProfit(company);
  const sentiment = (state.world.macro?.sentiment ?? 50) / 100;
  const marketMood = ruleEnabled(state, 'stockMarket') ? 0.72 + sentiment * 0.5 : 0.9;
  const brandPremium = 0.74 + (company.brand ?? 50) / 100 * 0.28 + (company.quality ?? 50) / 220;
  const growthPremium = 0.82 + (company.technology ?? 50) / 200;
  const earningsValue = Math.max(0, profit) * 5.4 * marketMood;
  const revenueValue = revenue * industry.revenueMultiple * 0.33 * brandPremium * growthPremium;
  const bookFloor = Math.max(0, company.equity ?? 0) * 0.58;
  const intangibles = ((company.brand ?? 40) * 0.16 + (company.quality ?? 40) * 0.08) * (state.world.groups[company.groupId]?.isPlayer ? 1.02 : 1);
  return roundTo(Math.max(bookFloor * 0.42, bookFloor + revenueValue * marketMood + earningsValue + intangibles), 2);
}

export function updateCompanyValuations(state) {
  const companies = Object.values(state.world.companies);
  for (const company of companies) {
    if (company.status !== 'active') {
      company.valuation = 0;
      continue;
    }
    company.valuation = companyValuation(state, company);
  }
}

function propertyValueForGroup(state, groupId) {
  if (!ruleEnabled(state, 'realEstate')) return 0;
  const player = state.player;
  if (!player?.holdings?.realEstate) return 0;
  return player.holdings.realEstate
    .filter((holding) => !holding.groupId || holding.groupId === groupId)
    .reduce((total, holding) => total + (holding.currentValue ?? holding.purchasePrice ?? 0), 0);
}

function playerPropertyIncome(state) {
  if (!ruleEnabled(state, 'realEstate')) return 0;
  return (state.player?.holdings?.realEstate ?? []).reduce(
    (total, holding) => total + (holding.monthlyIncome ?? 0),
    0,
  );
}

function futuresValueForGroup(state, groupId) {
  if (!ruleEnabled(state, 'futures') || groupId !== state.player?.groupId) return 0;
  return futuresPortfolioValue(state);
}

function updateRealEstate(state) {
  if (!ruleEnabled(state, 'realEstate')) return;
  const holdings = state.player?.holdings?.realEstate ?? [];
  for (const holding of holdings) {
    const region = state.world.regions[holding.regionId];
    if (!region) continue;
    const change = (region.propertyIndex / Math.max(1, holding.lastPropertyIndex ?? region.propertyIndex) - 1);
    holding.currentValue = roundTo((holding.currentValue ?? holding.purchasePrice) * (1 + change), 2);
    holding.lastPropertyIndex = region.propertyIndex;
    const grossIncome = (holding.currentValue * (holding.yieldRate ?? 0.055)) / 12;
    const country = state.world.countries[region.countryId];
    const propertyTaxRate = ruleEnabled(state, 'corporateTax') ? country?.propertyTax ?? 0.012 : 0;
    const propertyTax = (holding.currentValue * propertyTaxRate) / 12;
    holding.monthlyTax = roundTo(propertyTax, 3);
    holding.monthlyIncome = roundTo(Math.max(0, grossIncome - propertyTax), 3);
    if (propertyTax > 0) recordTaxRevenue(state, region.countryId, 'property', propertyTax);
  }
}

function fundCompanyCashDeficit(state, company, group) {
  if (company.cash >= 0) return { funded: 0, unfunded: 0 };
  const needs = Math.abs(company.cash);
  if (!Number.isFinite(needs)) {
    company.cash = 0;
    return { funded: 0, unfunded: 0 };
  }
  // 公司将自动透支视为短期银行借款。授信上限与产能/资产挂钩，
  // 避免亏损和利息互相放大成无限负债。
  const creditLimit = Math.max(company.capacity * 5.5, company.assets * 0.75);
  if (ruleEnabled(state, 'bankLoans')) {
    const room = Math.max(0, creditLimit - (company.liabilities ?? 0));
    const funded = Math.min(needs, room);
    company.liabilities = roundTo((company.liabilities ?? 0) + funded, 2);
    company.cash = 0;
    company.lastFunding = funded >= needs ? 'bank' : 'partial-overdraft';
    return { funded: roundTo(funded, 2), unfunded: roundTo(needs - funded, 2) };
  }
  const parentSupport = Math.min(needs, Math.max(0, group.cash ?? 0));
  group.cash = roundTo((group.cash ?? 0) - parentSupport, 2);
  company.cash = 0;
  company.assets = roundTo((company.assets ?? 0) + parentSupport, 2);
  company.equity = roundTo((company.equity ?? 0) + parentSupport, 2);
  company.lastFunding = parentSupport >= needs ? 'parent' : 'insolvent';
  return { funded: roundTo(parentSupport, 2), unfunded: roundTo(needs - parentSupport, 2) };
}

function restructureCompany(state, company, group) {
  const tick = state.clock.tick;
  const lastTick = company.lastRestructureTick ?? -9999;
  company.restructureCount = (company.restructureCount ?? 0) + 1;
  const floorAssets = Math.max(0.6, (company.capacity ?? 2) * 0.65);
  const liabilities = roundTo(floorAssets * 0.82, 2);
  const equity = roundTo(floorAssets - liabilities, 2);
  company.assets = roundTo(floorAssets, 2);
  company.liabilities = liabilities;
  company.equity = equity;
  company.cash = 0;
  // 重组后的企业仍继续经营；风险以标记、杠杆与财务报表体现，
  // 只有真正清算时才离开经营序列。
  company.status = 'active';
  company.lastRestructureTick = tick;
  company.distressed = true;
  company.restructured = true;
  company.capacity = roundTo(Math.max(0.5, company.capacity * 0.92), 2);
  state.world.stats.restructurings = (state.world.stats.restructurings ?? 0) + 1;
  if (tick - lastTick > 8 * 30) {
    pushEvent(state, {
      type: 'market',
      severity: 'warning',
      headline: `${company.name}启动债务重组`,
      body: `${company.name}的负债水平已不可持续。债权人与集团达成债转股安排，削减债务并把部分控制权价值转移给债权人。企业将继续经营，但规模与财务弹性已被削弱。`,
      tags: ['债务重组', company.name],
      groupIds: [group.id],
      companyIds: [company.id],
      countryIds: [company.countryId],
      industryIds: [company.industryId],
    });
  }
}

function applyCompanyPayout(state, company, group, prime) {
  if (prime) {
    company.assets = roundTo((company.liabilities ?? 0) + (company.equity ?? 0), 2);
    return 0;
  }
  if (company.cash == null) company.cash = 0;
  const funding = fundCompanyCashDeficit(state, company, group);
  let payout = 0;
  if ((company.monthly?.profit ?? 0) > 0 && company.cash > 0.6) {
    const payoutRate = group.isPlayer
      ? clamp(state.player?.strategy?.dividendRate ?? 0.15, 0, 0.6)
      : 0.35;
    payout = Math.min(company.cash - 0.4, company.monthly.profit * payoutRate);
    if (payout > 0) {
      company.cash = roundTo(company.cash - payout, 2);
      company.equity = roundTo(company.equity - payout, 2);
      distributeCompanyPayout(state, company, payout);
    }
  }
  let rawAssets = (company.liabilities ?? 0) + (company.equity ?? 0);
  const insolvent =
    !Number.isFinite(rawAssets) ||
    rawAssets <= 0.6 ||
    (company.equity ?? 0) < -Math.max(0.5, rawAssets * 0.35) ||
    (company.liabilities ?? 0) > Math.max(company.capacity * 7, rawAssets * 2.2);
  if (insolvent || funding.unfunded > 0.01) {
    const lastTick = company.lastRestructureTick ?? -9999;
    if (company.restructureCount >= 3 && lastTick > state.clock.tick - 6 * 30) {
      // 连续重组仍无法止血：进入清算。
      liquidateCompany(state, company, null);
      return roundTo(payout, 2);
    }
    if (state.clock.tick - lastTick > 2 * 30) {
      restructureCompany(state, company, group);
    } else {
      company.assets = roundTo(Math.max(0.4, (company.capacity ?? 2) * 0.6), 2);
      company.liabilities = roundTo(company.assets * 0.82, 2);
      company.equity = roundTo(company.assets - company.liabilities, 2);
      company.cash = 0;
    }
  } else {
    company.assets = roundTo(rawAssets, 2);
  }
  return roundTo(payout, 2);
}

function sweepExcessCompanyCash(state, company, group, prime) {
  if (prime || !group.isPlayer) return 0;
  const costs = Math.max(company.monthly?.costs ?? 0, (company.capacity ?? 0) * (company.fixedCostRate ?? 0));
  const reserve = Math.max(1.5, costs * 0.65);
  const excess = (company.cash ?? 0) - reserve;
  if (excess <= 0.4) return 0;
  const sweep = roundTo(excess * 0.35, 2);
  if (sweep <= 0) return 0;
  company.cash = roundTo((company.cash ?? 0) - sweep, 2);
  company.equity = roundTo((company.equity ?? 0) - sweep, 2);
  company.assets = roundTo((company.liabilities ?? 0) + (company.equity ?? 0), 2);
  // 资金归集是集团内部资产转移，公司市值随账面权益下调，避免集团净值凭空增加。
  company.valuation = roundTo(Math.max(0, (company.valuation ?? 0) - sweep), 2);
  company.lastCashSweep = sweep;
  company.lastCashSweepTick = state.clock.tick;
  group.cash = roundTo((group.cash ?? 0) + sweep, 2);
  return sweep;
}

function updateGroupFinancials(state, group, options) {
  const { prime = false } = options;
  const companies = group.companyIds
    .map((companyId) => state.world.companies[companyId])
    .filter((company) => company && company.status === 'active');
  const player = state.player?.groupId === group.id ? state.player : null;

  let revenue = 0;
  let companyProfit = 0;
  let costs = 0;
  let interest = 0;
  let tax = 0;
  let logistics = 0;
  let tariff = 0;
  let variableCosts = 0;
  let fixedCosts = 0;
  let marketing = 0;
  let rnd = 0;
  let fx = 0;
  let dividends = 0;
  let minorityProfit = 0;
  let employees = 0;
  const footprint = new Set();
  for (const company of companies) {
    revenue += company.monthly?.revenue ?? 0;
    companyProfit += company.monthly?.profit ?? 0;
    costs += company.monthly?.costs ?? 0;
    interest += company.monthly?.interest ?? 0;
    tax += company.monthly?.tax ?? 0;
    logistics += company.monthly?.logistics ?? 0;
    tariff += company.monthly?.tariff ?? 0;
    variableCosts += company.monthly?.variableCosts ?? 0;
    fixedCosts += company.monthly?.fixedCosts ?? 0;
    marketing += company.monthly?.marketing ?? 0;
    rnd += company.monthly?.rnd ?? 0;
    fx += company.monthly?.fx ?? 0;
    employees += company.employees ?? 0;
    for (const countryId of company.footprint ?? [company.countryId]) footprint.add(countryId);
    dividends += applyCompanyPayout(state, company, group, prime);
    minorityProfit += (1 - ownershipOf(company, group.id)) * (company.monthly?.profit ?? 0);
  }

  const cashSweep = prime
    ? 0
    : companies.reduce((total, company) => total + sweepExcessCompanyCash(state, company, group, prime), 0);
  const management = refreshGroupManagement(state, group, revenue);
  const overhead = prime ? 0 : management.overhead;
  const countryBanking = state.world.countries[group.countryId]?.banking;
  const depositRate = countryBanking?.depositRate ?? 0.025;
  const depositIncome = prime ? 0 : Math.max(0, group.cash ?? 0) * (depositRate / 12);
  const groupInterest = prime ? 0 : interestDueForOwner(state, 'group', group.id);
  const propertyIncome = prime ? 0 : playerPropertyIncome(state);
  const portfolioIncome = prime ? 0 : portfolioDividendIncome(group);
  const bondIncome = prime ? 0 : bondCouponIncomeForGroup(state, group.id);
  const totalCosts = costs + overhead + groupInterest;
  const groupProfit =
    companyProfit -
    overhead -
    groupInterest +
    propertyIncome +
    depositIncome +
    bondIncome -
    minorityProfit +
    portfolioIncome;
  const margin = revenue > 0 ? groupProfit / revenue : 0;

  if (!prime) {
    group.cash = roundTo(
      (group.cash ?? 0) + cashSweep - overhead - groupInterest + propertyIncome + depositIncome,
      2,
    );
    if (group.cash < 0) {
      const need = Math.abs(group.cash);
      const debtRatio = (group.debt ?? 0) / Math.max(1, group.assets ?? 0);
      const maxDebt = Math.max(35, (group.assets ?? 0) * 0.72, (group.valuation ?? 0) * 1.15);
      const canBorrowMore =
        ruleEnabled(state, 'bankLoans') &&
        debtRatio < 0.85 &&
        (group.debt ?? 0) + need <= maxDebt &&
        (group.debt ?? 0) < (group.valuation ?? 0) * 1.12;
      if (canBorrowMore) {
        group.debt = roundTo((group.debt ?? 0) + need, 2);
        group.cash = 0;
        group.lastFunding = 'group-overdraft';
      } else {
        // 集团层面的债务重组：债权人取得部分权益，旧股东被稀释。
        // 没有这道闸门，管理费与利息会在长期把集团拖入无限负债螺旋。
        const last = group.lastFinancialRestructureTick ?? -99999;
        if (state.clock.tick - last > 24 * 30) {
          const reduction = roundTo(
            Math.min((group.debt ?? 0) * 0.42, Math.max(need * 2.2, (group.debt ?? 0) * 0.22)),
            2,
          );
          group.debt = roundTo(Math.max(0, (group.debt ?? 0) - reduction), 2);
          group.cash = 0;
          group.lastFunding = 'restructured';
          group.lastFinancialRestructureTick = state.clock.tick;
          group.financialRestructures = (group.financialRestructures ?? 0) + 1;
          group.managementQuality = clamp((group.managementQuality ?? 60) - 1.5, 20, 97);
          if (group.isPlayer) {
            state.player.prestige = clamp((state.player.prestige ?? 50) - 3, 0, 100);
            if (state.player.board) {
              state.player.board.confidence = clamp((state.player.board.confidence ?? 60) - 5, 0, 100);
            }
          }
          pushEvent(state, {
            type: 'finance',
            severity: 'negative',
            headline: `${group.name}完成集团债务重组`,
            body: `管理费用与利息支出超过经营现金流，债权人与集团达成重组安排，约 ${formatMoney(reduction)} 债务被减记并转换为权益。${group.isPlayer ? '家族持股被稀释，董事会信心与家族声望受损。' : '集团控制权结构发生变化，经营将更趋保守。'}集团现金恢复为零，但信用评级与治理需要时间修复。`,
            tags: ['债务重组', '集团财务', group.isPlayer ? '家族集团' : 'AI集团'],
            groupIds: [group.id],
            countryIds: [group.countryId],
          });
        } else {
          // 冷却期内仍有缺口：压缩总部可支配支出，不再无限新增债务。
          group.cash = 0;
          group.lastFunding = 'austerity';
        }
      }
    }
  }

  group.monthly = {
    revenue: roundTo(revenue, 2),
    costs: roundTo(totalCosts, 2),
    profit: roundTo(groupProfit, 2),
    overhead: roundTo(overhead, 2),
    managementOverhead: roundTo(management.overhead, 2),
    coordinationPenalty: management.coordinationPenalty,
    groupInterest: roundTo(groupInterest, 2),
    interest: roundTo(groupInterest, 2),
    companyInterest: roundTo(interest, 2),
    variableCosts: roundTo(variableCosts, 2),
    fixedCosts: roundTo(fixedCosts, 2),
    marketing: roundTo(marketing, 2),
    rnd: roundTo(rnd, 2),
    fx: roundTo(fx, 2),
    tax: roundTo(tax, 2),
    logistics: roundTo(logistics, 2),
    tariff: roundTo(tariff, 2),
    dividends: roundTo(dividends, 2),
    cashSweep: roundTo(cashSweep, 2),
    propertyIncome: roundTo(propertyIncome, 2),
    depositIncome: roundTo(depositIncome, 2),
    portfolioIncome: roundTo(portfolioIncome, 2),
    bondIncome: roundTo(bondIncome, 2),
    minorityProfit: roundTo(minorityProfit, 2),
    effectiveInterestRate: effectiveInterestRate(state, 'group', group.id),
    margin: roundTo(margin, 4),
    net: roundTo(groupProfit, 2),
  };
  group.ttm = {
    revenue: roundTo(revenue * 12, 2),
    profit: roundTo(groupProfit * 12, 2),
    margin: roundTo(margin, 4),
    proForma: true,
  };
  group.metrics = {
    ...group.metrics,
    revenue: roundTo(revenue, 2),
    profit: roundTo(groupProfit, 2),
    margin: roundTo(margin, 4),
    employees,
    markets: footprint.size,
    companies: companies.length,
    interest: roundTo(interest + groupInterest, 2),
    tax: roundTo(tax, 2),
    marketShare:
      companies.length > 0
        ? roundTo(
            companies.reduce((total, company) => total + (company.marketShare ?? 0), 0) /
              companies.length,
            4,
          )
        : 0,
  };
  group.operatingCountries = [...footprint];

  const companyValue = companies.reduce((total, company) => total + (company.valuation ?? 0), 0);
  const minorityInterest = companies.reduce(
    (total, company) => total + minorityInterestAmount(state, group, company),
    0,
  );
  const portfolioValue = portfolioValueForGroup(state, group.id);
  const propertyValue = propertyValueForGroup(state, group.id);
  const futuresValue = futuresValueForGroup(state, group.id);
  const bondValue = bondValueForGroup(state, group.id);
  const tradingValue = tradingValueForGroup(state, group.id);
  group.marketValueOfCompanies = roundTo(companyValue, 2);
  group.minorityInterest = roundTo(minorityInterest, 2);
  group.portfolioValue = roundTo(portfolioValue, 2);
  group.tradingValue = roundTo(tradingValue, 2);
  group.assets = roundTo(
    companies.reduce((total, company) => total + (company.assets ?? 0), 0) +
      (group.cash ?? 0) +
      propertyValue +
      futuresValue +
      bondValue +
      portfolioValue +
      tradingValue,
    2,
  );
  group.liabilities = roundTo(
    companies.reduce((total, company) => total + (company.liabilities ?? 0), 0) +
      (group.debt ?? 0) +
      minorityInterest,
    2,
  );
  group.equity = roundTo((group.assets ?? 0) - (group.liabilities ?? 0), 2);
  const economicCompanyValue = companyValue - minorityInterest + portfolioValue;
  if (ruleEnabled(state, 'stockMarket')) {
    const noise = group.isPlayer ? 1 : 0.96 + (group.managementQuality ?? 60) / 1000;
    group.valuation = roundTo(
      Math.max(
        0,
        (economicCompanyValue + group.cash - group.debt + propertyValue + futuresValue + bondValue + tradingValue) *
          noise,
      ),
      2,
    );
  } else {
    group.valuation = roundTo(
      Math.max(
        0,
        economicCompanyValue + group.cash - group.debt + propertyValue + futuresValue + bondValue + tradingValue,
      ),
      2,
    );
  }
  group.sharePrice = roundTo(group.valuation / (Math.max(1, group.shares) / 1_000_000), 2);

  group.stockChange = 0;
  if (group.history?.length) {
    const previous = group.history.at(-1).valuation;
    group.stockChange = previous > 0 ? group.valuation / previous - 1 : 0;
  }

  if (!prime && group.isPlayer) {
    updateBoardConfidence(state, group);
  }

  if (!prime) {
    group.history.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      valuation: group.valuation,
      netWorth: group.valuation,
      cash: group.cash,
      debt: group.debt,
      revenue: group.monthly.revenue,
      profit: group.monthly.profit,
      margin: group.monthly.margin,
    });
    if (group.history.length > HISTORY_LIMIT) group.history.shift();
  } else if (!group.history?.length) {
    group.history = [
      {
        tick: 0,
        year: state.clock.year,
        month: state.clock.month,
        valuation: group.valuation,
        netWorth: group.valuation,
        cash: group.cash,
        debt: group.debt,
        revenue: group.monthly.revenue,
        profit: group.monthly.profit,
        margin: group.monthly.margin,
      },
    ];
  }

  return group;
}

export function updateBoardConfidence(state, group) {
  if (!ruleEnabled(state, 'boardSystem')) {
    group.boardConfidence = 62;
    return;
  }
  if (!state.player) return;
  const players = state.world.groups[group.id];
  if (!players) return;
  const marginScore = clamp((group.monthly?.margin ?? 0) * 120, -16, 16);
  const growthScore = clamp((group.stockChange ?? 0) * 100, -6, 6);
  const leveragePenalty = clamp((group.debt ?? 0) / Math.max(1, group.valuation) * 18, 0, 18);
  const target = clamp(54 + marginScore + growthScore - leveragePenalty, 8, 96);
  const current = state.player.board?.confidence ?? 62;
  state.player.board = {
    ...state.player.board,
    confidence: roundTo(current + (target - current) * 0.16, 1),
    lastReviewTick: state.clock.tick,
  };
}

export function settleGroupFinances(state, options = {}) {
  const { prime = false } = options;
  updateCompanyValuations(state);
  updateRealEstate(state);
  for (const group of Object.values(state.world.groups)) {
    if (group.status !== 'active') continue;
    updateGroupFinancials(state, group, { prime });
  }
  updateStockIndex(state, { prime });
  if (!prime) updatePlayerObjectives(state);
  updateGlobalEconomyAfterSettlement(state, { prime });
}

export function updateStockIndex(state, options = {}) {
  const { prime = false } = options;
  const groups = Object.values(state.world.groups).filter((group) => group.status === 'active');
  const totalMarketCap = groups.reduce((total, group) => total + Math.max(0, group.valuation ?? 0), 0);
  const index = state.world.indices;
  if (prime || !index.market?.length) {
    index.baseMarketCap = totalMarketCap || 1;
    index.market = [{ tick: state.clock.tick, year: state.clock.year, month: state.clock.month, value: 1000 }];
  } else {
    const base = marketCapBase(state);
    const value = clamp(roundTo((totalMarketCap / Math.max(1, base)) * 1000, 2), 120, 10000);
    index.market.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      value,
    });
    if (index.market.length > HISTORY_LIMIT) index.market.shift();
  }
  state.world.macro.marketCap = roundTo(totalMarketCap, 2);
}

function updateCountryEconomies(state, rng) {
  const globalInflation =
    COUNTRIES.reduce((total, country) => total + (state.world.countries[country.id]?.inflation ?? 0), 0) /
    COUNTRIES.length;
  const globalPolicyRate =
    COUNTRIES.reduce((total, country) => total + (state.world.countries[country.id]?.policyRate ?? 0.05), 0) /
    COUNTRIES.length;
  for (const countryDefinition of COUNTRIES) {
    const country = state.world.countries[countryDefinition.id];
    if (!country) continue;
    const regions = Object.values(state.world.regions).filter((region) => region.countryId === country.id);
    country.gdp = roundTo(regions.reduce((total, region) => total + region.gdp, 0), 2);
    country.population = roundTo(regions.reduce((total, region) => total + region.population, 0), 3);
    const inflationTarget = countryDefinition.inflationTarget;
    country.inflation = clamp(
      country.inflation + (inflationTarget - country.inflation) * 0.08 + rng.normal(0, 0.0016),
      0.002,
      0.2,
    );
    const policyTarget = clamp(
      country.inflation + 0.022 + (state.world.macro?.creditStress ?? 0.15) * 0.03,
      0.015,
      0.22,
    );
    country.policyRate = clamp(
      country.policyRate + (policyTarget - country.policyRate) * 0.1 + rng.normal(0, 0.0008),
      0.01,
      0.24,
    );
    country.priceLevel = roundTo(country.priceLevel * (1 + country.inflation / 12), 3);
    const confidenceTarget = clamp(
      countryDefinition.consumerConfidence +
        (state.world.macro?.sentiment ?? 50) * 0.12 -
        state.world.macro.creditStress * 10,
      20,
      92,
    );
    country.consumerConfidence = roundTo(
      clamp(country.consumerConfidence + (confidenceTarget - country.consumerConfidence) * 0.12 + rng.normal(0, 0.9), 18, 96),
      1,
    );
    const inflationDifferential = country.inflation - globalInflation;
    const tradeBalanceEffect = clamp(
      (country.trade?.balance ?? 0) / Math.max(1, country.gdp * 1000) * 0.7,
      -0.012,
      0.012,
    );
    const interestDifferential = clamp((country.policyRate - globalPolicyRate) * 0.1, -0.008, 0.008);
    const capitalFlow = clamp(
      (country.stockChange ?? 0) * 0.03 + ((state.world.macro?.sentiment ?? 50) - 50) / 12000,
      -0.006,
      0.006,
    );
    country.capitalFlow = roundTo(capitalFlow, 5);
    const currencyChange = clamp(
      (country.consumerConfidence - 62) / 2200 -
        inflationDifferential * 0.2 +
        (country.stability - 65) / 1600 +
        (1 - country.currencyRate) * 0.025 +
        tradeBalanceEffect +
        interestDifferential +
        capitalFlow +
        rng.normal(0, 0.007),
      -0.06,
      0.06,
    );
    country.currencyRate = roundTo(
      clamp(country.currencyRate * (1 + currencyChange), 0.32, 2.8),
      5,
    );
    country.currencyChange = roundTo(currencyChange, 5);
    country.stability = clamp(
      country.stability +
        (countryDefinition.stability * 100 - country.stability) * 0.018 +
        rng.normal(0, 0.1),
      22,
      98,
    );
    if (country.tradeStatus === 'normal' && country.tradeOpenness < 0.45 && rng.bool(0.03)) {
      country.tradeStatus = 'strained';
    } else if (country.tradeStatus === 'strained' && rng.bool(0.12)) {
      country.tradeStatus = 'normal';
    }
    country.history.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      gdp: country.gdp,
      inflation: roundTo(country.inflation, 4),
      currencyRate: country.currencyRate,
      consumerConfidence: country.consumerConfidence,
      tradeBalance: roundTo(country.trade?.balance ?? 0, 2),
      policyRate: roundTo(country.policyRate, 5),
    });
    if (country.history.length > 60) country.history.shift();
  }
}

function updateGlobalEconomyAfterSettlement(state, options) {
  const { prime = false } = options;
  if (prime) {
    const revenue = Object.values(state.world.groups).reduce((total, group) => total + (group.monthly?.revenue ?? 0), 0);
    const profit = Object.values(state.world.groups).reduce((total, group) => total + (group.monthly?.profit ?? 0), 0);
    state.world.macro.globalMargin = revenue > 0 ? profit / revenue : 0;
    return;
  }
  const macro = state.world.macro;
  const revenue = Object.values(state.world.groups).reduce((total, group) => total + (group.monthly?.revenue ?? 0), 0);
  const profit = Object.values(state.world.groups).reduce((total, group) => total + (group.monthly?.profit ?? 0), 0);
  const margin = revenue > 0 ? profit / revenue : 0;
  macro.globalMargin = roundTo(margin, 4);
  const sentimentTarget = clamp(44 + margin * 240 - macro.creditStress * 28, 20, 82);
  macro.sentiment = roundTo(
    clamp(macro.sentiment + (sentimentTarget - macro.sentiment) * 0.12, 15, 92),
    2,
  );
  macro.creditStress = roundTo(
    clamp(macro.creditStress + (0.18 - margin * 0.4 - macro.creditStress) * 0.08, 0.03, 0.8),
    3,
  );
  macro.commodityIndex = roundTo(
    Object.values(state.world.markets).reduce((total, market) => total + market.priceIndex, 0) /
      Math.max(1, Object.keys(state.world.markets).length),
    2,
  );
  macro.cycle =
    macro.sentiment < 28
      ? 'recession'
      : macro.sentiment < 44
        ? 'slowdown'
        : macro.sentiment > 68
          ? 'expansion'
          : 'steady';
  macro.demandModifier = roundTo(
    clamp(0.9 + macro.sentiment / 500 + (macro.cycle === 'recession' ? -0.09 : 0), 0.68, 1.14),
    4,
  );
  state.world.indices.netWorth = state.world.indices.netWorth ?? [];
  const playerGroup = state.world.groups[state.player?.groupId];
  const globalValuation = Object.values(state.world.groups)
    .filter((group) => group.status === 'active')
    .reduce((total, group) => total + group.valuation, 0);
  state.world.indices.netWorth.push({
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    player: roundTo(playerGroup?.valuation ?? 0, 2),
    global: roundTo(globalValuation, 2),
  });
  if (state.world.indices.netWorth.length > HISTORY_LIMIT) state.world.indices.netWorth.shift();
}

export function updateMacroMonth(state, rng) {
  updateCountryEconomies(state, rng);
  const macro = state.world.macro;
  const volatility =
    (DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard).volatility ?? 1;
  macro.sentiment = roundTo(
    clamp(macro.sentiment + rng.normal(0, 1.2 * volatility), 12, 92),
    2,
  );
  macro.creditStress = roundTo(
    clamp(macro.creditStress + rng.normal(0, 0.008 * volatility), 0.02, 0.85),
    3,
  );
  if (ruleEnabled(state, 'stockMarket')) {
    macro.stockVolatility = roundTo(0.018 + macro.creditStress * 0.045 + Math.abs(macro.sentiment - 50) / 1200, 4);
  } else {
    macro.stockVolatility = 0;
  }
}

export function countPlayerInfluencedRegions(state) {
  const playerId = state.player?.groupId;
  if (!playerId) return 0;
  let count = 0;
  for (const region of Object.values(state.world.regions)) {
    const ranked = Object.entries(region.influenceShare ?? region.influence ?? {})
      .map(([groupId, share]) => [groupId, share])
      .sort((a, b) => b[1] - a[1]);
    const rank = ranked.findIndex(([groupId]) => groupId === playerId);
    if (rank === 0) count += 1;
  }
  return count;
}

export function playerMarketCountryCount(state) {
  const group = state.world.groups[state.player?.groupId];
  if (!group) return 0;
  const set = new Set();
  for (const companyId of group.companyIds) {
    const company = state.world.companies[companyId];
    if (!company || company.status !== 'active') continue;
    for (const countryId of company.footprint ?? [company.countryId]) set.add(countryId);
  }
  return set.size;
}

export function updatePlayerObjectives(state) {
  if (!state.player?.objectives) return;
  const playerGroup = state.world.groups[state.player.groupId];
  if (!playerGroup) return;
  const companies = (playerGroup.companyIds ?? []).map((id) => state.world.companies[id]).filter((company) => company?.status === 'active');
  const history = playerGroup.history ?? [];
  const recentProfit = history.at(-1)?.profit ?? playerGroup.monthly?.profit ?? 0;
  const priorProfit = history.at(-4)?.profit ?? recentProfit;
  const profitGrowth = priorProfit >= 0 ? (recentProfit - priorProfit) / Math.max(1, Math.abs(priorProfit)) : 0;
  const shareRegions = Object.values(state.world.regions ?? {}).filter((region) => (region.influenceShare?.[state.player.groupId] ?? 0) >= 0.08).length;
  const industryValues = {};
  for (const group of Object.values(state.world.groups ?? {})) {
    for (const companyId of group.companyIds ?? []) {
      const company = state.world.companies[companyId];
      if (!company || company.status !== 'active') continue;
      industryValues[company.industryId] = Math.max(industryValues[company.industryId] ?? 0, group.valuation ?? 0);
    }
  }
  const playerIndustryTop = companies.some((company) => (industryValues[company.industryId] ?? 0) === (playerGroup.valuation ?? 0));
  const values = {
    netWorth: playerGroup.valuation,
    assets: playerGroup.assets,
    influencedRegions: countPlayerInfluencedRegions(state),
    marketCountries: playerMarketCountryCount(state),
    acquisitions: state.world.stats?.playerAcquisitions ?? 0,
    yearsSurvived: Math.floor(state.clock.tick / DAYS_PER_YEAR),
    lossCompanies: companies.filter((company) => (company.monthly?.profit ?? 0) < 0).length,
    profitableCompanies: companies.filter((company) => (company.monthly?.profit ?? 0) > 0).length,
    shareRegions,
    profitGrowth: roundTo(profitGrowth, 3),
    techScore: Math.max(0, ...companies.map((company) => company.technology ?? 0)),
    industryLeader: playerIndustryTop ? 1 : 0,
  };
  for (const objective of state.player.objectives) {
    const current = values[objective.metric] ?? 0;
    objective.progress = roundTo(current, 2);
    const met = objective.direction === 'down' ? current <= objective.target : current >= objective.target;
    if (objective.status === 'active' && met) {
      objective.status = 'completed';
      objective.completedTick = state.clock.tick;
      objective.progress = objective.target;
      if (!objective.rewardApplied) {
        objective.rewardApplied = true;
        const reward = String(objective.reward ?? '');
        if (reward.includes('董事会信心') && state.player.board) {
          const amount = Number(reward.match(/\+(\d+)/)?.[1] ?? 2);
          state.player.board.confidence = clamp((state.player.board.confidence ?? 60) + amount, 0, 100);
        }
        if (reward.includes('家族声望') || reward.includes('声望')) {
          state.player.prestige = clamp((state.player.prestige ?? 50) + 2, 0, 100);
        }
        pushEvent(state, {
          type: 'objective',
          severity: 'positive',
          headline: `目标完成：${objective.title}`,
          body: `你完成了「${objective.title}」。${objective.reward ? `奖励：${objective.reward}。` : ''}`,
          tags: ['目标', '长期经营'],
          groupIds: [state.player.groupId],
        });
      }
    }
  }
  updateAchievements(state);
}

export function updatePlayerObjectiveVisuals(state) {
  if (!state.player) return;
  const group = state.world.groups[state.player.groupId];
  if (!group) return;
  group.metrics.netWorth = group.valuation;
  group.metrics.debtRatio = group.liabilities > 0 ? group.debt / Math.max(1, group.valuation) : 0;
  group.metrics.companyCount = group.companyIds.length;
}

export function startingStartProfile(state) {
  return START_BY_ID[state.config.basic.startSize] ?? START_BY_ID.medium;
}

export function difficultyProfile(state) {
  return DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
}

export function industryValuationMultiple(industryId) {
  return INDUSTRY_BY_ID[industryId]?.revenueMultiple ?? 1;
}

export function sumActiveCompaniesValue(state) {
  return Object.values(state.world.companies)
    .filter((company) => company.status === 'active')
    .reduce((total, company) => total + company.valuation, 0);
}
