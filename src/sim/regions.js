/**
 * 区域经济的慢变量模拟。
 * ------------------------------------------------------------------
 * 每月更新人口、GDP、就业、技能、基础设施、营商环境、地产价格等。
 * 目标是产生可信的中期趋势，而不是每天跳动的小游戏数字。
 * 外部冲击由事件系统叠加到国家宏观与区域指标，不在此处硬编码剧情。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import { clamp, roundTo } from '../core/format.js';

function meanRevert(current, target, speed) {
  return current + (target - current) * speed;
}

function regionGrowthRate(state, region, country) {
  const macro = state.world.macro;
  const potentialFactor = (region.potential - 50) / 10000;
  const infrastructureFactor = ((region.infrastructure - 50) / 100) * 0.0045;
  const skillsFactor = ((region.training - 50) / 100) * 0.003;
  const businessFactor = ((region.businessClimate - 50) / 100) * 0.004;
  const corruptionDrag = (region.corruption / 100) * 0.0035;
  const healthDrag = ((100 - region.sanitation) / 100) * 0.0018;
  const nationalGrowth = country?.longTermGrowth ?? 0.015;
  const globalSentiment = ((macro?.sentiment ?? 50) - 50) / 100 * 0.004;
  const crisisDrag = (macro?.creditStress ?? 0.15) * 0.006;
  return (
    nationalGrowth +
    potentialFactor +
    infrastructureFactor +
    skillsFactor +
    businessFactor -
    corruptionDrag -
    healthDrag +
    globalSentiment -
    crisisDrag
  );
}

export function updateRegionsMonth(state, rng) {
  const mode = state.config.basic.generationMode;
  for (const region of Object.values(state.world.regions)) {
    const country = state.world.countries[region.countryId];
    const definition = COUNTRY_BY_ID[region.countryId];
    if (!country || !definition) continue;
    const annualGrowth = clamp(regionGrowthRate(state, region, country), -0.055, 0.085);
    const monthlyGrowth = Math.pow(1 + annualGrowth, 1 / 12) - 1 + rng.normal(0, 0.0007);
    const newGdp = region.gdp * (1 + monthlyGrowth);
    const popGrowthAnnual = clamp(
      0.0025 + (region.potential - 55) / 100000 + (region.businessClimate - 55) / 220000 - (region.skill - 65) / 160000,
      -0.012,
      0.028,
    );
    const newPopulation = region.population * (1 + popGrowthAnnual / 12 + rng.normal(0, 0.00018));
    region.gdp = roundTo(Math.max(1, newGdp), 3);
    region.population = roundTo(Math.max(0.12, newPopulation), 3);
    region.laborForce = roundTo(region.population * (0.46 + (region.potential / 100) * 0.18), 3);

    const unemploymentTarget = clamp(
      5.2 +
        (55 - region.potential) * 0.045 +
        (55 - region.training) * 0.02 +
        (country.stability < 60 ? 1.1 : 0) -
        (region.infrastructure - 50) * 0.018 +
        (state.world.macro.creditStress - 0.15) * 3,
      2.2,
      19,
    );
    region.unemployment = roundTo(
      clamp(meanRevert(region.unemployment, unemploymentTarget, 0.08) + rng.normal(0, 0.07), 1.8, 23),
      2,
    );

    const infrastructureTarget = clamp(
      region.infrastructure +
        (region.development?.infrastructureInvestment ?? 0) * 0.0006 +
        (country.governance - 0.6) * 2,
      10,
      99,
    );
    region.infrastructure = clamp(
      roundTo(meanRevert(region.infrastructure, infrastructureTarget, 0.01) + rng.normal(0, 0.025), 10, 99),
      10,
      99,
    );
    region.training = clamp(
      roundTo(
        meanRevert(
          region.training,
          clamp(
            region.training + (region.development?.trainingInvestment ?? 0) * 0.0008 + (definition.education - 0.7) * 2,
            10,
            99,
          ),
          0.012,
        ) + rng.normal(0, 0.02),
        2,
      ),
      8,
      99,
    );
    region.sanitation = clamp(
      roundTo(
        meanRevert(
          region.sanitation,
          clamp(
            region.sanitation + (region.development?.healthInvestment ?? 0) * 0.0007 + (definition.health - 0.7) * 3,
            8,
            99,
          ),
          0.012,
        ) + rng.normal(0, 0.025),
        2,
      ),
      8,
      99,
    );
    region.businessClimate = clamp(
      roundTo(
        meanRevert(
          region.businessClimate,
          clamp(
            43 +
              country.governance * 24 +
              region.infrastructure * 0.14 +
              region.training * 0.09 -
              region.corruption * 0.22 +
              (definition.stability - 0.6) * 16,
            16,
            97,
          ),
          0.012,
        ) + rng.normal(0, 0.04),
        2,
      ),
      8,
      99,
    );
    region.corruption = clamp(
      roundTo(
        meanRevert(
          region.corruption,
          clamp(
            definition.corruption * 100 * 0.65 +
              (100 - region.businessClimate) * 0.25 -
              (region.training - 45) * 0.08,
            2,
            95,
          ),
          0.012,
        ) + rng.normal(0, 0.03),
        2,
      ),
      2,
      95,
    );
    region.skill = clamp(
      roundTo(
        meanRevert(region.skill, region.training * 0.72 + region.businessClimate * 0.22, 0.012) +
          rng.normal(0, 0.025),
        2,
      ),
      8,
      99,
    );
    region.technology = clamp(
      roundTo(
        meanRevert(region.technology, (region.skill * 0.5 + region.businessClimate * 0.3 + definition.education * 20), 0.009) +
          rng.normal(0, 0.035),
        2,
      ),
      8,
      99,
    );
    region.consumerPower = clamp(
      roundTo(
        meanRevert(
          region.consumerPower,
          clamp(
            18 +
              (region.gdp / Math.max(0.2, region.population)) * 4.1 +
              country.consumerConfidence * 0.42 -
              region.unemployment * 0.8,
            12,
            98,
          ),
          0.1,
        ) + rng.normal(0, 0.12),
        2,
      ),
      8,
      99,
    );
    region.logisticsCost = clamp(
      roundTo(meanRevert(region.logisticsCost, 100 - region.infrastructure * 0.72 - country.tradeOpenness * 12, 0.015), 2),
      6,
      96,
    );
    const propertyGrowth =
      annualGrowth / 12 +
      (region.population / Math.max(1, region.gdp)) * 0.0005 +
      (state.world.macro?.creditStress ?? 0.15) * 0.004 +
      rng.normal(0, 0.0025);
    region.propertyIndex = roundTo(
      Math.max(20, (region.propertyIndex ?? 100) * (1 + clamp(propertyGrowth, -0.03, 0.035))),
      2,
    );
    region.consumerConfidence = roundTo(
      clamp(
        (region.consumerConfidence ?? 60) +
          (country.consumerConfidence - (region.consumerConfidence ?? 60)) * 0.1 +
          rng.normal(0, 0.5),
        12,
        96,
      ),
      1,
    );
    region.lastUpdatedTick = state.clock.tick;
    region.history.push({
      tick: state.clock.tick,
      year: state.clock.year,
      month: state.clock.month,
      gdp: roundTo(region.gdp, 2),
      population: roundTo(region.population, 3),
      unemployment: region.unemployment,
      businessClimate: roundTo(region.businessClimate, 1),
      propertyIndex: roundTo(region.propertyIndex, 1),
    });
    if (region.history.length > 60) region.history.shift();
    // 投资效果缓慢计入存量，避免一次投资永久无限叠加。
    if (region.development) {
      region.development.infrastructureInvestment = Math.max(
        0,
        (region.development.infrastructureInvestment ?? 0) * 0.998,
      );
      region.development.trainingInvestment = Math.max(0, (region.development.trainingInvestment ?? 0) * 0.998);
      region.development.healthInvestment = Math.max(0, (region.development.healthInvestment ?? 0) * 0.998);
    }
  }
  // 劳动力在区域内缓慢迁移：高工资、低失业与更好的营商环境吸引人口，
  // 但迁移速度很低，避免月度数值跳跃。商品与资本流动分别由市场撮合和
  // 投资/并购系统表达。
  const byCountry = {};
  for (const region of Object.values(state.world.regions)) {
    (byCountry[region.countryId] ??= []).push(region);
  }
  for (const countryRegions of Object.values(byCountry)) {
    if (countryRegions.length < 2) continue;
    const totalLabor = countryRegions.reduce((total, region) => total + region.laborForce, 0);
    const scored = countryRegions.map((region) => ({
      region,
      score: Math.max(
        0.2,
        0.42 +
          region.wageLevel / 160 +
          (100 - region.unemployment) / 180 +
          region.businessClimate / 320 +
          region.infrastructure / 400,
      ),
    }));
    const totalScore = scored.reduce((total, item) => total + item.score, 0);
    for (const item of scored) {
      const target = (totalLabor * item.score) / Math.max(0.001, totalScore);
      const delta = (target - item.region.laborForce) * 0.008;
      item.region.laborForce = Math.max(0.05, roundTo(item.region.laborForce + delta, 3));
      item.region.population = Math.max(0.08, roundTo(item.region.population + delta * 1.12, 3));
    }
  }
  // 国家层面的 GDP 汇总在宏观系统中完成，避免两个系统同时写同一字段。
}

export function regionDevelopmentIndex(region) {
  if (!region) return 0;
  return Math.round(
    region.infrastructure * 0.25 +
      region.training * 0.2 +
      region.sanitation * 0.2 +
      region.businessClimate * 0.2 +
      (100 - region.corruption) * 0.15,
  );
}

export function estimateRegionInvestmentImpact(region, kind) {
  if (!region) return null;
  const currentValue =
    kind === 'infrastructure'
      ? region.infrastructure
      : kind === 'training'
        ? region.training
        : region.sanitation;
  const residual = Math.max(2, 100 - currentValue);
  const effectiveness = clamp(
    (kind === 'infrastructure' ? 0.9 : kind === 'training' ? 0.85 : 0.8) *
      (0.5 + residual / 120) *
      (1 + (55 - region.corruption) / 180),
    0.25,
    1.25,
  );
  return {
    currentValue,
    effectiveness,
    estimatedGain: roundTo((4.5 + (kind === 'infrastructure' ? 2.2 : 1.5)) * effectiveness, 1),
  };
}
