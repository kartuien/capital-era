/**
 * 商业关系：长期采购、技术授权与合同执行。
 * ------------------------------------------------------------------
 * 同一集团可以在一个行业合作、在另一个行业竞争。合同不是永久增益：
 * 有期限、月度费用、供应商/买方履约能力和关系约束。供应链合同会降低
 * 买方的投入成本波动；技术授权会提升被授权方技术并支付许可费。
 */
import { INDUSTRY_BY_ID } from '../data/industries.js';
import { INDUSTRY_CHAINS, TRADE_CONFIG } from '../data/economy.js';
import { clamp, roundTo } from '../core/format.js';
import { pushEvent } from './events.js';

export function ensureAgreements(state) {
  state.world.agreements = Array.isArray(state.world.agreements) ? state.world.agreements : [];
  for (const company of Object.values(state.world.companies)) {
    company.contracts = Array.isArray(company.contracts) ? company.contracts : [];
  }
  return state.world.agreements;
}

function upstreamIndustriesOf(industryId) {
  return (INDUSTRY_CHAINS[industryId]?.inputs ?? []).map((input) => input.industryId);
}

export function supplyPartnerCandidates(state, buyerCompanyId) {
  const buyer = state.world.companies[buyerCompanyId];
  if (!buyer) return [];
  const upstream = new Set(upstreamIndustriesOf(buyer.industryId));
  if (!upstream.size) return [];
  return Object.values(state.world.companies)
    .filter(
      (company) =>
        company.status === 'active' &&
        company.id !== buyer.id &&
        upstream.has(company.industryId),
    )
    .map((supplier) => {
      const supplierGroup = state.world.groups[supplier.controllingGroupId];
      const relation = supplierGroup?.relations?.[buyer.controllingGroupId] ?? 0;
      const reliability =
        0.35 +
        (supplier.quality ?? 50) / 160 +
        (supplier.efficiency ?? 0.6) * 0.25 +
        relation / 400 -
        (supplier.distressMonths ?? 0) * 0.03;
      return {
        supplier,
        supplierGroup,
        relation,
        reliability: roundTo(clamp(reliability, 0.05, 0.98), 3),
        existing: supplier.contracts?.some(
          (contract) => contract.status === 'active' && contract.counterpartyCompanyId === buyer.id,
        ),
      };
    })
    .sort((a, b) => b.reliability - a.reliability);
}

export function licensePartnerCandidates(state, licenseeCompanyId) {
  const licensee = state.world.companies[licenseeCompanyId];
  if (!licensee) return [];
  return Object.values(state.world.companies)
    .filter(
      (company) =>
        company.status === 'active' &&
        company.id !== licensee.id &&
        company.technology > licensee.technology + 5,
    )
    .map((licensor) => {
      const group = state.world.groups[licensor.controllingGroupId];
      const relation = group?.relations?.[licensee.controllingGroupId] ?? 0;
      const fit = licensor.industryId === licensee.industryId ? 1.25 : 1;
      return {
        licensor,
        group,
        relation,
        fit,
        premium: Math.round(clamp((licensor.technology - licensee.technology) * 0.8 + relation * 0.2, 5, 99)),
      };
    })
    .sort((a, b) => b.fit * b.premium - a.fit * a.premium);
}

export function agreementTerms(state, type, monthlyValue, months, discount = 0.04) {
  return {
    type,
    monthlyValue: roundTo(Number(monthlyValue), 2),
    months: Math.round(Number(months)),
    discount: roundTo(Number(discount), 3),
  };
}

function acceptanceFor(state, buyerCompany, supplierCompany, type, relations) {
  const buyerGroup = state.world.groups[buyerCompany.controllingGroupId];
  const supplierGroup = state.world.groups[supplierCompany.controllingGroupId];
  const relation = supplierGroup?.relations?.[buyerCompany.controllingGroupId] ?? 0;
  const sameGroup = buyerGroup?.id === supplierGroup?.id;
  const base =
    0.3 +
    relation / 160 +
    (supplierGroup?.cooperation ?? 0.5) * 0.25 +
    (sameGroup ? 0.3 : 0) +
    (supplierCompany.distressMonths > 0 ? 0.08 : 0);
  const typeBonus = type === 'supply' ? 0.08 : 0.04;
  return clamp(base + typeBonus, 0.04, 0.96);
}

export function createSupplyContract(state, { buyerCompanyId, supplierCompanyId, monthlyValue, months, discount }) {
  ensureAgreements(state);
  const buyer = state.world.companies[buyerCompanyId];
  const supplier = state.world.companies[supplierCompanyId];
  if (!buyer || !supplier || buyer.status !== 'active' || supplier.status !== 'active') {
    return { ok: false, message: '合同双方必须处于正常经营状态。' };
  }
  if (!upstreamIndustriesOf(buyer.industryId).includes(supplier.industryId)) {
    return { ok: false, message: `${supplier.name}不是${buyer.name}所在产业的上游供应商。` };
  }
  if ((buyer.contracts?.length ?? 0) >= TRADE_CONFIG.maxContractsPerCompany) {
    return { ok: false, message: '买方公司合同数量已达上限。' };
  }
  const value = roundTo(Number(monthlyValue), 2);
  const duration = Math.round(Number(months));
  if (!Number.isFinite(value) || value < 0.5 || value > 25) return { ok: false, message: '月度采购额需在 0.5–25M¤。' };
  if (!Number.isFinite(duration) || duration < 6 || duration > 36) return { ok: false, message: '合同期限需在 6–36 个月。' };
  if ((buyer.monthly?.revenue ?? 0) > 0 && value > buyer.monthly.revenue * 0.35) {
    return { ok: false, message: '合同采购额不能超过买方月营收的 35%。' };
  }
  const rate = clamp(Number(discount) || 0.04, 0.01, 0.15);
  const acceptance = acceptanceFor(state, buyer, supplier, 'supply');
  const id = `agreement-${state.world.agreements.length + 1}-${state.clock.tick}`;
  const agreement = {
    id,
    type: 'supply',
    buyerCompanyId: buyer.id,
    supplierCompanyId: supplier.id,
    buyerGroupId: buyer.controllingGroupId,
    supplierGroupId: supplier.controllingGroupId,
    monthlyValue: value,
    discount: rate,
    coverage: clamp(value / Math.max(1, buyer.monthly?.revenue ?? value * 10), 0.03, 0.3),
    monthsRemaining: duration,
    totalMonths: duration,
    startTick: state.clock.tick,
    endTick: state.clock.tick + duration * 30,
    status: 'active',
    acceptance,
    createdAtYear: state.clock.year,
    createdAtMonth: state.clock.month,
  };
  state.world.agreements.push(agreement);
  buyer.contracts = buyer.contracts ?? [];
  supplier.contracts = supplier.contracts ?? [];
  buyer.contracts.push({
    id,
    type: 'supply',
    counterpartyCompanyId: supplier.id,
    monthlyValue: value,
    discount: rate,
    coverage: agreement.coverage,
    status: 'active',
    startsTick: state.clock.tick,
    endsTick: agreement.endTick,
  });
  supplier.contracts.push({
    id,
    type: 'supply',
    counterpartyCompanyId: buyer.id,
    monthlyValue: value,
    discount: rate,
    coverage: agreement.coverage,
    status: 'active',
    startsTick: state.clock.tick,
    endsTick: agreement.endTick,
  });
  const buyerGroup = state.world.groups[buyer.controllingGroupId];
  const supplierGroup = state.world.groups[supplier.controllingGroupId];
  if (buyerGroup && supplierGroup) {
    buyerGroup.relations[supplierGroup.id] = clamp((buyerGroup.relations[supplierGroup.id] ?? 0) + 7, -100, 100);
    supplierGroup.relations[buyerGroup.id] = clamp((supplierGroup.relations[buyerGroup.id] ?? 0) + 7, -100, 100);
  }
  pushEvent(state, {
    type: 'contract',
    severity: 'positive',
    headline: `${buyer.name}与${supplier.name}签订长期采购合同`,
    body: `合同期限 ${duration} 个月，月度采购额 ${value.toFixed(2)}M¤，价格折让 ${(rate * 100).toFixed(1)}%。采购稳定性与投入成本波动将得到改善。`,
    tags: ['供应链合同', '长期采购', INDUSTRY_BY_ID[supplier.industryId]?.shortName],
    groupIds: [buyerGroup?.id, supplierGroup?.id].filter(Boolean),
    companyIds: [buyer.id, supplier.id],
    countryIds: [buyer.countryId, supplier.countryId],
    industryIds: [buyer.industryId, supplier.industryId],
  });
  state.world.stats.tradeContracts = (state.world.stats.tradeContracts ?? 0) + 1;
  return { ok: true, agreement, acceptance, message: `合同已签署：月度采购 ${value.toFixed(2)}M¤，期限 ${duration} 个月。` };
}

export function createLicenseAgreement(state, { licenseeCompanyId, licensorCompanyId, monthlyFee, months }) {
  ensureAgreements(state);
  const licensee = state.world.companies[licenseeCompanyId];
  const licensor = state.world.companies[licensorCompanyId];
  if (!licensee || !licensor || licensee.status !== 'active' || licensor.status !== 'active') {
    return { ok: false, message: '授权双方必须处于正常经营状态。' };
  }
  if (licensor.technology <= licensee.technology + 3) {
    return { ok: false, message: '授权方没有足够的技术领先。' };
  }
  const fee = roundTo(Number(monthlyFee), 2);
  const duration = Math.round(Number(months));
  if (!Number.isFinite(fee) || fee < 0.2 || fee > 10) return { ok: false, message: '月度许可费需在 0.2–10M¤。' };
  if (!Number.isFinite(duration) || duration < 12 || duration > 60) return { ok: false, message: '授权期限需在 12–60 个月。' };
  const acceptance = acceptanceFor(state, licensee, licensor, 'licensing');
  const id = `license-${state.world.agreements.length + 1}-${state.clock.tick}`;
  const agreement = {
    id,
    type: 'licensing',
    licenseeCompanyId: licensee.id,
    licensorCompanyId: licensor.id,
    licenseeGroupId: licensee.controllingGroupId,
    licensorGroupId: licensor.controllingGroupId,
    monthlyFee: fee,
    monthsRemaining: duration,
    totalMonths: duration,
    startTick: state.clock.tick,
    endTick: state.clock.tick + duration * 30,
    status: 'active',
    acceptance,
    createdAtYear: state.clock.year,
    createdAtMonth: state.clock.month,
  };
  state.world.agreements.push(agreement);
  licensee.contracts = licensee.contracts ?? [];
  licensor.contracts = licensor.contracts ?? [];
  licensee.contracts.push({
    id,
    type: 'licensing',
    counterpartyCompanyId: licensor.id,
    monthlyValue: fee,
    status: 'active',
    startsTick: state.clock.tick,
    endsTick: agreement.endTick,
  });
  licensor.contracts.push({
    id,
    type: 'licensing',
    counterpartyCompanyId: licensee.id,
    monthlyValue: fee,
    status: 'active',
    startsTick: state.clock.tick,
    endsTick: agreement.endTick,
  });
  const licenseeGroup = state.world.groups[licensee.controllingGroupId];
  const licensorGroup = state.world.groups[licensor.controllingGroupId];
  if (licenseeGroup && licensorGroup) {
    licenseeGroup.relations[licensorGroup.id] = clamp((licenseeGroup.relations[licensorGroup.id] ?? 0) + 9, -100, 100);
    licensorGroup.relations[licenseeGroup.id] = clamp((licensorGroup.relations[licenseeGroup.id] ?? 0) + 9, -100, 100);
  }
  pushEvent(state, {
    type: 'contract',
    severity: 'positive',
    headline: `${licensee.name}获得${licensor.name}技术授权`,
    body: `许可费 ${fee.toFixed(2)}M¤/月，期限 ${duration} 个月。被授权方将逐步提升技术能力，授权方获得稳定的知识产权收入。`,
    tags: ['技术授权', '知识产权', INDUSTRY_BY_ID[licensor.industryId]?.shortName],
    groupIds: [licenseeGroup?.id, licensorGroup?.id].filter(Boolean),
    companyIds: [licensee.id, licensor.id],
    countryIds: [licensee.countryId, licensor.countryId],
    industryIds: [licensee.industryId, licensor.industryId],
  });
  state.world.stats.tradeContracts = (state.world.stats.tradeContracts ?? 0) + 1;
  return {
    ok: true,
    agreement,
    acceptance,
    message: `技术授权合同已签署：${fee.toFixed(2)}M¤/月，期限 ${duration} 个月。`,
  };
}

function adjustCompany(company, amount, field) {
  if (!company || amount <= 0) return 0;
  const available = Math.max(0, company.cash ?? 0);
  const paid = Math.min(amount, available);
  if (paid <= 0) return 0;
  company.cash = roundTo(company.cash - paid, 2);
  company.equity = roundTo((company.equity ?? 0) - paid, 2);
  company.monthly = company.monthly ?? {};
  company.monthly.costs = roundTo((company.monthly.costs ?? 0) + paid, 2);
  company.monthly.profit = roundTo((company.monthly.profit ?? 0) - paid, 2);
  company.monthly[field] = roundTo((company.monthly[field] ?? 0) + paid, 2);
  return paid;
}

export function processAgreementsMonth(state) {
  ensureAgreements(state);
  const active = [];
  for (const agreement of state.world.agreements) {
    if (agreement.status !== 'active') continue;
    if (state.clock.tick >= agreement.endTick) {
      agreement.status = 'expired';
      markContractStatus(state, agreement, 'expired');
      continue;
    }
    const buyer = state.world.companies[agreement.buyerCompanyId];
    const supplier = state.world.companies[agreement.supplierCompanyId];
    const licensee = state.world.companies[agreement.licenseeCompanyId];
    const licensor = state.world.companies[agreement.licensorCompanyId];
    if (agreement.type === 'supply') {
      const fee = roundTo((agreement.monthlyValue ?? 0) * 0.012, 4);
      if (buyer && supplier && buyer.cash >= fee) {
        buyer.cash = roundTo(buyer.cash - fee, 2);
        supplier.cash = roundTo((supplier.cash ?? 0) + fee, 2);
        buyer.monthly = buyer.monthly ?? {};
        supplier.monthly = supplier.monthly ?? {};
        buyer.monthly.contractCost = roundTo((buyer.monthly.contractCost ?? 0) + fee, 2);
        supplier.monthly.contractIncome = roundTo((supplier.monthly.contractIncome ?? 0) + fee, 2);
        buyer.monthly.costs = roundTo((buyer.monthly.costs ?? 0) + fee, 2);
        buyer.monthly.profit = roundTo((buyer.monthly.profit ?? 0) - fee, 2);
      }
    } else if (agreement.type === 'licensing' && licensee && licensor) {
      const fee = agreement.monthlyFee ?? 0;
      if (licensee.cash >= fee) {
        licensee.cash = roundTo(licensee.cash - fee, 2);
        licensor.cash = roundTo((licensor.cash ?? 0) + fee, 2);
        licensee.monthly = licensee.monthly ?? {};
        licensor.monthly = licensor.monthly ?? {};
        licensee.monthly.licenseFee = roundTo((licensee.monthly.licenseFee ?? 0) + fee, 2);
        licensor.monthly.licenseIncome = roundTo((licensor.monthly.licenseIncome ?? 0) + fee, 2);
        licensee.monthly.costs = roundTo((licensee.monthly.costs ?? 0) + fee, 2);
        licensee.monthly.profit = roundTo((licensee.monthly.profit ?? 0) - fee, 2);
        const gap = Math.max(0, (licensor.technology ?? 50) - (licensee.technology ?? 50));
        if (gap > 1) {
          licensee.technology = roundTo(clamp((licensee.technology ?? 50) + Math.min(0.9, gap * 0.018), 5, 99), 2);
        }
      }
    }
    agreement.monthsRemaining = Math.max(0, agreement.monthsRemaining - 1);
    active.push(agreement);
  }
  // 清理已经过期/失效的合同引用。
  for (const company of Object.values(state.world.companies)) {
    if (!company.contracts?.length) continue;
    for (const contract of company.contracts) {
      const agreement = state.world.agreements.find((item) => item.id === contract.id);
      if (!agreement) contract.status = 'expired';
      else contract.status = agreement.status;
    }
    company.contracts = company.contracts.filter((contract) => contract.status === 'active');
  }
  return active;
}

function markContractStatus(state, agreement, status) {
  for (const companyId of [
    agreement.buyerCompanyId,
    agreement.supplierCompanyId,
    agreement.licenseeCompanyId,
    agreement.licensorCompanyId,
  ].filter(Boolean)) {
    const company = state.world.companies[companyId];
    if (!company) continue;
    for (const contract of company.contracts ?? []) {
      if (contract.id === agreement.id) contract.status = status;
    }
  }
}

export function agreementsForCompany(state, companyId) {
  return state.world.agreements.filter(
    (agreement) =>
      agreement.buyerCompanyId === companyId ||
      agreement.supplierCompanyId === companyId ||
      agreement.licenseeCompanyId === companyId ||
      agreement.licensorCompanyId === companyId,
  );
}

export function agreementSummary(state, agreement) {
  const buyer = state.world.companies[agreement.buyerCompanyId];
  const supplier = state.world.companies[agreement.supplierCompanyId];
  const licensee = state.world.companies[agreement.licenseeCompanyId];
  const licensor = state.world.companies[agreement.licensorCompanyId];
  return {
    ...agreement,
    buyer,
    supplier,
    licensee,
    licensor,
    title:
      agreement.type === 'supply'
        ? `${buyer?.name ?? ''} ← ${supplier?.name ?? ''}`
        : `${licensee?.name ?? ''} ← ${licensor?.name ?? ''}`,
  };
}
