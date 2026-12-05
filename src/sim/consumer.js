/**
 * 消费者与产品定价。
 * ------------------------------------------------------------------
 * 消费者不是一条总需求曲线，而是由区域收入、消费信心、价格敏感度、
 * 品牌与品质偏好共同形成的分层需求。企业可以通过价格定位获取份额，
 * 但高价会降低成交权重；品牌与品质则提高成交权重。
 */
import { INDUSTRY_CHAINS, CONSUMER_ARCHETYPES } from '../data/economy.js';
import { productAppealFactor } from '../data/products.js';
import { clamp, roundTo } from '../core/format.js';

export function ensureConsumerState(state) {
  for (const region of Object.values(state.world.regions)) {
    if (!region.consumer) {
      const archetype = CONSUMER_ARCHETYPES[region.type] ?? CONSUMER_ARCHETYPES.urban;
      region.consumer = {
        archetype: region.type,
        incomeIndex: 50,
        savingsRate: archetype.savingsRate,
        priceSensitivity: archetype.priceSensitivity,
        brandAffinity: archetype.brandAffinity,
        qualityPreference: archetype.qualityPreference,
        localBias: archetype.localBias,
        segments: { mass: 0.52, middle: 0.34, affluent: 0.14 },
        budget: 0,
        lastUpdatedTick: 0,
      };
    }
  }
}

export function updateConsumerMonth(state) {
  ensureConsumerState(state);
  for (const region of Object.values(state.world.regions)) {
    const country = state.world.countries[region.countryId];
    const consumer = region.consumer;
    const perCapita = region.gdp / Math.max(0.1, region.population);
    const targetIncome = clamp(18 + perCapita * 1.35 + (region.consumerPower - 50) * 0.2, 12, 98);
    consumer.incomeIndex = roundTo(consumer.incomeIndex + (targetIncome - consumer.incomeIndex) * 0.16, 2);
    const affluentShare = clamp(0.045 + consumer.incomeIndex / 560, 0.04, 0.26);
    const middleShare = clamp(0.2 + consumer.incomeIndex / 330, 0.24, 0.48);
    consumer.segments = {
      mass: roundTo(clamp(1 - affluentShare - middleShare, 0.28, 0.7), 3),
      middle: roundTo(middleShare, 3),
      affluent: roundTo(affluentShare, 3),
    };
    const confidence = (region.consumerConfidence ?? 60) + (country.consumerConfidence - 60) * 0.2;
    consumer.savingsRate = roundTo(
      clamp(
        (CONSUMER_ARCHETYPES[region.type]?.savingsRate ?? 0.2) -
          (confidence - 60) / 1200 +
          region.unemployment / 700,
        0.06,
        0.42,
      ),
      3,
    );
    consumer.budget = roundTo(
      region.gdp * 1000 * (1 - consumer.savingsRate) * 0.46 * (0.7 + confidence / 200),
      2,
    );
    consumer.lastUpdatedTick = state.clock.tick;
  }
}

/**
 * 最终消费行业的需求偏好调整。只对最终消费部分生效，B2B 部分保持
 * 由产值、价格和产业景气驱动。
 */
export function consumerMarketFactor(state, region, industry) {
  const chain = INDUSTRY_CHAINS[industry.id];
  const consumer = region.consumer;
  if (!chain || !consumer) return 1;
  const finalShare = chain.finalShare ?? 0.5;
  if (finalShare <= 0) return 1;
  const incomeEffect = (consumer.incomeIndex - 50) / 620;
  const confidence = (region.consumerConfidence ?? 60) / 100;
  const preference =
    (consumer.qualityPreference - 0.6) * 0.16 +
    (consumer.brandAffinity - 0.55) * 0.1 -
    (consumer.priceSensitivity - 0.6) * 0.04;
  const segmentEffect =
    consumer.segments.affluent * 0.05 + consumer.segments.middle * 0.028 - consumer.segments.mass * 0.01;
  return clamp(1 + (incomeEffect + preference + segmentEffect + (confidence - 0.62) * 0.12) * finalShare, 0.78, 1.26);
}

function averageMarketProfile(state, countryId) {
  const regions = Object.values(state.world.regions).filter((region) => region.countryId === countryId);
  if (!regions.length) {
    return {
      priceSensitivity: 0.65,
      brandAffinity: 0.55,
      qualityPreference: 0.65,
      localBias: 0.45,
      incomeIndex: 55,
    };
  }
  const aggregate = regions.reduce(
    (total, region) => {
      total.priceSensitivity += region.consumer?.priceSensitivity ?? 0.65;
      total.brandAffinity += region.consumer?.brandAffinity ?? 0.55;
      total.qualityPreference += region.consumer?.qualityPreference ?? 0.65;
      total.localBias += region.consumer?.localBias ?? 0.45;
      total.incomeIndex += region.consumer?.incomeIndex ?? 55;
      return total;
    },
    { priceSensitivity: 0, brandAffinity: 0, qualityPreference: 0, localBias: 0, incomeIndex: 0 },
  );
  const count = regions.length;
  return {
    priceSensitivity: aggregate.priceSensitivity / count,
    brandAffinity: aggregate.brandAffinity / count,
    qualityPreference: aggregate.qualityPreference / count,
    localBias: aggregate.localBias / count,
    incomeIndex: aggregate.incomeIndex / count,
  };
}

/**
 * 企业在目标国家市场的成交吸引力（不含供给与准入）。
 * 价格是相对市场的倍数：1.0 = 市场均价。
 */
export function companyMarketAppeal(state, company, industry, marketCountryId) {
  const profile = averageMarketProfile(state, marketCountryId);
  const chain = INDUSTRY_CHAINS[industry.id];
  const finalWeight = chain?.finalShare ?? 0.5;
  const price = Math.max(0.72, Math.min(1.4, company.pricePosition ?? 1));
  const priceElasticity = 0.55 + profile.priceSensitivity * (industry.elasticity ?? 0.6) * 1.25;
  const priceFactor = Math.pow(price, -priceElasticity * finalWeight - 0.14);
  const brandFactor = 1 + ((company.brand ?? 50) - 50) / 100 * (profile.brandAffinity ?? 0.55) * 0.28;
  const qualityFactor = 1 + ((company.quality ?? 50) - 50) / 100 * (profile.qualityPreference ?? 0.65) * 0.24;
  const technologyFactor = 1 + ((company.technology ?? 50) - 50) / 100 * 0.08;
  const localBias =
    company.countryId === marketCountryId ? 1 + (profile.localBias ?? 0.45) * 0.06 : 1;
  const segmentAppeal = 0.9 + (profile.incomeIndex ?? 50) / 500;
  const productFactor = productAppealFactor(company, company.regionId);
  return clamp(priceFactor * brandFactor * qualityFactor * technologyFactor * localBias * segmentAppeal * productFactor, 0.32, 2.25);
}

export function updateCompanyPricePosition(company, nextPosition) {
  const numeric = Number(nextPosition);
  if (!Number.isFinite(numeric)) return company.pricePosition ?? 1;
  company.pricePosition = roundTo(clamp(numeric, 0.8, 1.3), 3);
  company.priceHistory = company.priceHistory ?? [];
  company.priceHistory.push({ tick: company.priceHistory.length, position: company.pricePosition });
  if (company.priceHistory.length > 24) company.priceHistory.shift();
  return company.pricePosition;
}
