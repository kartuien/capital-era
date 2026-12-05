/**
 * 世界事件系统。
 * ------------------------------------------------------------------
 * 事件既是叙事，也是经济冲击来源：
 * - 行业繁荣 / 危机 → 临时需求修正
 * - 技术突破 → 企业技术、品牌与产能提升
 * - 政策 / 贸易冲突 → 税率、关税、利率与贸易摩擦变化
 * - 腐败事件 → 区域营商环境和成本承压
 * - 破产 → 资不抵债的企业退出市场
 * - 收购机会 → 给玩家与 AI 提供可洽谈资产
 * 新事件会进入全局新闻流，并可按 groupIds/companyIds 关联到实体。
 */
import { COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../data/industries.js';
import { getRegionsOfCountry, REGION_BY_ID } from '../data/regions.js';
import { DIFFICULTY_BY_ID, ruleEnabled } from '../data/settings.js';
import { familyNamePool, givenNamePool } from '../data/names.js';
import { clamp, formatMoney, roundTo } from '../core/format.js';

const EVENT_LIMIT = 240;
const NEWS_LIMIT = 40;

let localEventCounter = 0;

function nextEventId(state) {
  if (!state.world.eventCounter) {
    state.world.eventCounter =
      Math.max(
        0,
        ...state.world.events.map((event) => {
          const parsed = Number(String(event.id).split('-').at(-1));
          return Number.isFinite(parsed) ? parsed : 0;
        }),
      ) + 1;
  }
  state.world.eventCounter += 1;
  localEventCounter += 1;
  return `evt-${state.world.eventCounter}`;
}

export function pushEvent(state, draft) {
  const event = {
    id: nextEventId(state),
    tick: state.clock.tick,
    year: state.clock.year,
    month: state.clock.month,
    day: state.clock.day,
    type: draft.type ?? 'world',
    severity: draft.severity ?? 'info',
    headline: draft.headline ?? '世界商业简报',
    body: draft.body ?? '',
    tags: draft.tags ?? [],
    groupIds: draft.groupIds ?? [],
    countryIds: draft.countryIds ?? [],
    companyIds: draft.companyIds ?? [],
    industryIds: draft.industryIds ?? [],
    read: false,
    createdAt: Date.now(),
  };
  state.world.events.unshift(event);
  if (state.world.events.length > EVENT_LIMIT) state.world.events.pop();
  state.world.news = [event, ...(state.world.news ?? [])].slice(0, NEWS_LIMIT);
  for (const groupId of event.groupIds) {
    const group = state.world.groups[groupId];
    if (group) group.news = [event, ...(group.news ?? [])].slice(0, 16);
  }
  for (const companyId of event.companyIds) {
    const company = state.world.companies[companyId];
    if (company) company.news = [event, ...(company.news ?? [])].slice(0, 12);
  }
  if (state.world.pendingToasts) {
    state.world.pendingToasts.push({
      id: event.id,
      headline: event.headline,
      severity: event.severity,
      type: event.type,
    });
    if (state.world.pendingToasts.length > 8) state.world.pendingToasts.shift();
  }
  return event;
}

export function markEventRead(state, eventId) {
  const event = state.world.events.find((item) => item.id === eventId);
  if (event) event.read = true;
}

export function markAllEventsRead(state) {
  for (const event of state.world.events) event.read = true;
}

export function latestEvents(state, limit = 8, filter = null) {
  let events = state.world.events ?? [];
  if (filter) events = events.filter(filter);
  return events.slice(0, limit);
}

export function activeEffectsOf(state, type = null) {
  const effects = state.world.effects ?? [];
  return type ? effects.filter((effect) => effect.type === type && effect.untilTick > state.clock.tick) : effects;
}

function pushEffect(state, effect) {
  state.world.effects = state.world.effects ?? [];
  state.world.effects.push(effect);
}

function effectDemandMultiplier(state, industryId) {
  let multiplier = 1;
  for (const effect of activeEffectsOf(state)) {
    if (effect.type === 'industryBoom' && effect.industryId === industryId) multiplier *= effect.multiplier ?? 1.2;
    if (effect.type === 'crisis' && (!effect.industryId || effect.industryId === industryId)) {
      multiplier *= effect.demandMultiplier ?? 1;
    }
  }
  return multiplier;
}

export { effectDemandMultiplier };

function expireEffects(state) {
  if (!state.world.effects?.length) return;
  state.world.effects = state.world.effects.filter((effect) => effect.untilTick > state.clock.tick);
  for (const effect of state.world.effects) {
    if (effect.type === 'industryBoom') {
      for (const market of Object.values(state.world.markets)) {
        if (market.industryId === effect.industryId) {
          // 趋势平滑由市场自身完成，这里只负责移除临时加成。
        }
      }
    }
  }
}

function eventRate(state, key) {
  return state.config.eventRates?.[key] ?? 1;
}

function actionChanceMonthly(base, rate) {
  return clamp(base * rate, 0, 0.75);
}

function maybeCooldown(state, key, months, tick) {
  const cooldowns = state.world.eventState.cooldowns ?? {};
  const until = cooldowns[key] ?? 0;
  if (until > tick) return false;
  cooldowns[key] = tick + months * 30;
  state.world.eventState.cooldowns = cooldowns;
  return true;
}

function chooseRandomGroup(state, rng, predicate = () => true) {
  const candidates = Object.values(state.world.groups).filter(
    (group) => group.status === 'active' && predicate(group),
  );
  return rng.pick(candidates);
}

function chooseRandomCompany(state, rng, predicate = () => true) {
  const candidates = Object.values(state.world.companies).filter(
    (company) => company.status === 'active' && predicate(company),
  );
  return rng.pick(candidates);
}

function triggerTechBreakthrough(state, rng) {
  if (!maybeCooldown(state, 'techBreakthrough', 8, state.clock.tick)) return;
  const company = chooseRandomCompany(state, rng, (item) => item.technology > 48);
  if (!company) return;
  const group = state.world.groups[company.groupId];
  const gain = rng.range(1.8, 5.4);
  company.technology = roundTo(clamp(company.technology + gain, 10, 99), 1);
  company.quality = roundTo(clamp(company.quality + gain * 0.55, 10, 99), 1);
  company.capacity = roundTo(company.capacity * (1 + rng.range(0.008, 0.025)), 2);
  company.upgradeLevel = (company.upgradeLevel ?? 0) + 1;
  pushEvent(state, {
    type: 'tech',
    severity: 'positive',
    headline: `${company.name}完成一项工艺突破`,
    body: `${INDUSTRY_BY_ID[company.industryId]?.name ?? '产业'}领域出现新的效率改进。${group?.name ?? '市场'}的研发团队将技术转化为产能与品质优势，行业竞争门槛随之抬高。`,
    tags: ['技术突破', INDUSTRY_BY_ID[company.industryId]?.shortName ?? '产业'],
    groupIds: group ? [group.id] : [],
    companyIds: [company.id],
    industryIds: [company.industryId],
  });
}

function triggerIndustryBoom(state, rng) {
  if (!maybeCooldown(state, 'industryBoom', 10, state.clock.tick)) return;
  const industry = rng.pick(INDUSTRIES.filter((item) => item.cyclicality > 0.25));
  if (!industry) return;
  const months = rng.int(6, 13);
  const multiplier = roundTo(rng.range(1.12, 1.34), 3);
  pushEffect(state, {
    type: 'industryBoom',
    industryId: industry.id,
    multiplier,
    untilTick: state.clock.tick + months * 30,
    label: `${industry.shortName}景气周期`,
  });
  const leadingCompany = chooseRandomCompany(state, rng, (company) => company.industryId === industry.id);
  pushEvent(state, {
    type: 'market',
    severity: 'positive',
    headline: `${industry.shortName}产业进入景气周期`,
    body: `终端需求与投资订单同步上升，${industry.shortName}市场在未来 ${months} 个月获得约 ${Math.round((multiplier - 1) * 100)}% 的需求加成。具备产能与渠道的企业最可能受益。`,
    tags: ['行业繁荣', industry.shortName],
    industryIds: [industry.id],
    companyIds: leadingCompany ? [leadingCompany.id] : [],
    groupIds: leadingCompany ? [leadingCompany.groupId] : [],
  });
}

function triggerCrisis(state, rng) {
  if (!ruleEnabled(state, 'economicCrises')) return;
  if (!maybeCooldown(state, 'economicCrisis', 30, state.clock.tick)) return;
  const months = rng.int(8, 16);
  const demandMultiplier = roundTo(rng.range(0.78, 0.9), 3);
  state.world.macro.creditStress = clamp((state.world.macro.creditStress ?? 0.16) + rng.range(0.12, 0.23), 0, 0.9);
  state.world.macro.sentiment = clamp((state.world.macro.sentiment ?? 50) - rng.range(7, 16), 8, 90);
  pushEffect(state, {
    type: 'crisis',
    demandMultiplier,
    untilTick: state.clock.tick + months * 30,
    label: '信用收缩',
  });
  const country = rng.pick(Object.values(state.world.countries));
  pushEvent(state, {
    type: 'crisis',
    severity: 'negative',
    headline: `全球信用周期突然收紧`,
    body: `融资条件恶化，企业与家庭同时推迟支出。未来 ${months} 个月内重点市场需求约下降 ${Math.round((1 - demandMultiplier) * 100)}%，高杠杆集团将承受更大压力。${country ? `${COUNTRY_BY_ID[country.id]?.name ?? ''}率先进入风险排查。` : ''}`,
    tags: ['经济危机', '信用收缩'],
    countryIds: country ? [country.id] : [],
  });
}

function triggerCorruption(state, rng) {
  if (!maybeCooldown(state, 'corruption', 7, state.clock.tick)) return;
  const region = rng.weighted(
    Object.values(state.world.regions),
    (item) => 0.25 + item.corruption / 45,
  );
  if (!region) return;
  const impact = rng.range(1, 3);
  region.corruption = clamp(roundTo(region.corruption + impact, 1), 0, 98);
  region.businessClimate = clamp(roundTo(region.businessClimate - impact * 0.55, 1), 5, 99);
  const company = chooseRandomCompany(state, rng, (item) => item.regionId === region.id);
  const group = company ? state.world.groups[company.groupId] : null;
  pushEvent(state, {
    type: 'corruption',
    severity: 'negative',
    headline: `${region.name}曝出审批丑闻`,
    body: `一项地方采购调查让许可流程再度收紧。${company ? `${company.name}正在接受合规审查，短期成本与声誉承压。` : '在当地经营的企业将面临更高的非正式成本。'}制度问题属于具体治理机制，不应归咎于当地居民。`,
    tags: ['腐败事件', region.name],
    countryIds: [region.countryId],
    groupIds: group ? [group.id] : [],
    companyIds: company ? [company.id] : [],
  });
}

function triggerPolicyChange(state, rng) {
  if (!maybeCooldown(state, 'policyChange', 6, state.clock.tick)) return;
  const country = rng.pick(Object.values(state.world.countries));
  if (!country) return;
  const definition = COUNTRY_BY_ID[country.id];
  const options = [];
  options.push('tax');
  options.push('rate');
  if (ruleEnabled(state, 'internationalTrade')) options.push('tariff');
  if (ruleEnabled(state, 'tradePolicy')) options.push('trade');
  const kind = rng.pick(options);
  let headline;
  let body;
  if (kind === 'tax') {
    const delta = rng.pick([-0.02, -0.01, 0.01, 0.02]);
    country.taxRate = clamp(roundTo(country.taxRate + delta, 3), 0.08, 0.42);
    headline = `${definition.name}调整企业所得税`;
    body = `新税率定为 ${(country.taxRate * 100).toFixed(1)}%，预计影响企业税后利润与资本回报预期。`;
  } else if (kind === 'rate') {
    const delta = rng.pick([-0.005, 0.005, 0.01]);
    country.policyRate = clamp(roundTo(country.policyRate + delta, 4), 0.012, 0.2);
    headline = `${definition.name}调整政策利率`;
    body = `基准利率调整为 ${(country.policyRate * 100).toFixed(2)}%，融资成本与估值折现率随之改变。`;
  } else if (kind === 'tariff') {
    const delta = rng.pick([-0.02, -0.01, 0.01, 0.025]);
    country.tariffRate = clamp(roundTo(country.tariffRate + delta, 3), 0.01, 0.35);
    headline = `${definition.name}调整进口关税`;
    body = `平均关税变为 ${(country.tariffRate * 100).toFixed(1)}%，跨境销售与供应链成本将重新定价。`;
  } else {
    const delta = rng.pick([-0.05, 0.05]);
    country.tradeStatus = delta > 0 ? 'strained' : 'normal';
    headline = `${definition.name}更新贸易政策`;
    body = delta > 0 ? '部分跨境交易被纳入额外审查，贸易摩擦在短期内上升。' : '新的贸易便利化安排生效，跨境经营摩擦下降。';
  }
  pushEvent(state, {
    type: 'policy',
    severity: kind === 'tariff' && country.tariffRate > 0.2 ? 'warning' : 'neutral',
    headline,
    body,
    tags: ['政策变化', definition.name],
    countryIds: [country.id],
  });
}

function triggerTradeConflict(state, rng) {
  if (!ruleEnabled(state, 'internationalTrade')) return;
  if (!maybeCooldown(state, 'tradeConflict', 8, state.clock.tick)) return;
  const country = rng.pick(Object.values(state.world.countries));
  if (!country) return;
  const definition = COUNTRY_BY_ID[country.id];
  country.tariffRate = clamp(roundTo(country.tariffRate + rng.range(0.015, 0.04), 3), 0.01, 0.38);
  country.tradeStatus = 'strained';
  pushEvent(state, {
    type: 'trade',
    severity: 'negative',
    headline: `${definition.name}与主要贸易伙伴出现摩擦`,
    body: `新关税与检验要求正在压低跨境利润率。依赖海外收入的企业需要重新评估市场集中度与供应链韧性。`,
    tags: ['贸易冲突', definition.name],
    countryIds: [country.id],
  });
}

function triggerResourceShock(state, rng) {
  if (!maybeCooldown(state, 'resourceShock', 9, state.clock.tick)) return;
  const industry = rng.pick(INDUSTRIES.filter((item) => ['energy', 'mining', 'agriculture'].includes(item.id)));
  if (!industry) return;
  const up = rng.next() > 0.32;
  const shock = up ? rng.range(0.08, 0.2) : -rng.range(0.06, 0.14);
  const markets = Object.values(state.world.markets).filter((market) => market.industryId === industry.id);
  for (const market of markets) {
    market.priceIndex = roundTo(
      clamp(market.priceIndex * (1 + shock), 68, 172),
      2,
    );
    market.previousPriceIndex = market.priceIndex / (1 + shock);
    market.priceChange = roundTo(shock, 4);
  }
  pushEvent(state, {
    type: 'resource',
    severity: up ? 'warning' : 'positive',
    headline: `${industry.shortName}价格${up ? '急剧上涨' : '明显回落'}`,
    body: `${industry.shortName}市场出现${up ? '供给扰动与抢购' : '需求转弱与库存积压'}，价格指数一次性变动 ${(shock * 100).toFixed(1)}%。下游企业将通过投入成本指数感受到这次冲击。`,
    tags: ['资源价格', industry.shortName],
    industryIds: [industry.id],
  });
}

function triggerRegionalRecession(state, rng) {
  if (!maybeCooldown(state, 'regionalRecession', 12, state.clock.tick)) return;
  const region = rng.weighted(
    Object.values(state.world.regions),
    (item) => 0.4 + item.gdp / 1200 + item.unemployment / 35,
  );
  if (!region) return;
  const depth = rng.range(0.015, 0.05);
  region.gdp = roundTo(region.gdp * (1 - depth), 2);
  region.consumerPower = clamp(roundTo(region.consumerPower - rng.range(1.2, 3.2), 1), 5, 99);
  region.businessClimate = clamp(roundTo(region.businessClimate - rng.range(0.6, 2.1), 1), 5, 99);
  region.regionalRecessionUntilTick = state.clock.tick + rng.int(3, 7) * 30;
  pushEvent(state, {
    type: 'regional',
    severity: 'negative',
    headline: `${region.name}出现区域性衰退`,
    body: `订单、消费与投资同步走弱，区域 GDP 短期收缩 ${(depth * 100).toFixed(1)}%，消费能力与营商环境承压。当地企业和区域总部将首当其冲。`,
    tags: ['地区经济衰退', region.name],
    countryIds: [region.countryId],
  });
}

function triggerManagementTurnover(state, rng) {
  if (!maybeCooldown(state, 'managementTurnover', 7, state.clock.tick)) return;
  const company = chooseRandomCompany(state, rng, (item) => (item.assets ?? 0) > 14);
  if (!company) return;
  const oldCeo = company.ceo;
  const given = rng.pick(givenNamePool(company.countryId));
  const family = rng.pick(familyNamePool(company.countryId));
  company.ceo = `${given}·${family}`;
  company.efficiency = roundTo(clamp((company.efficiency ?? 0.6) - rng.range(0.008, 0.035), 0.2, 0.95), 4);
  company.brand = roundTo(clamp(company.brand - rng.range(0.3, 1.5), 1, 99), 1);
  if (company.manager) {
    company.manager = null;
  }
  const group = state.world.groups[company.controllingGroupId ?? company.groupId];
  pushEvent(state, {
    type: 'management',
    severity: 'neutral',
    headline: `${company.name}管理层更替`,
    body: `${oldCeo ?? '前任管理层'}离任，${company.ceo}接任。过渡期可能造成执行效率下降与客户关系波动，自动化经营尤其依赖新管理层的磨合。`,
    tags: ['管理层更替', company.name],
    groupIds: group ? [group.id] : [],
    companyIds: [company.id],
    countryIds: [company.countryId],
    industryIds: [company.industryId],
  });
}

function triggerAcquisitionOpportunity(state, rng) {
  if (!ruleEnabled(state, 'mergers')) return;
  if (!maybeCooldown(state, 'acquisition', 5, state.clock.tick)) return;
  const candidates = Object.values(state.world.companies).filter(
    (company) =>
      company.status === 'active' &&
      !company.isPlayerOwned &&
      !company.forSale &&
      company.groupId !== state.player?.groupId,
  );
  if (!candidates.length) return;
  const target = rng.weighted(candidates, (company) => 0.5 + company.valuation / 500);
  if (!target) return;
  const seller = state.world.groups[target.groupId];
  target.forSale = true;
  target.askingPrice = roundTo(target.valuation * rng.range(1.08, 1.24), 2);
  target.forSaleSinceTick = state.clock.tick;
  pushEvent(state, {
    type: 'acquisition',
    severity: 'neutral',
    headline: `${seller?.name ?? '一家集团'}考虑出售${target.name}`,
    body: `市场消息称，${target.name}的股权已进入洽谈阶段，卖方心理价约为 ${formatMoney(target.askingPrice)}。有并购能力的集团可以提出正式要约。`,
    tags: ['收购机会', target.name],
    groupIds: seller ? [seller.id] : [],
    companyIds: [target.id],
    countryIds: [target.countryId],
    industryIds: [target.industryId],
  });
}

function triggerBankruptcy(state, rng) {
  if (!ruleEnabled(state, 'bankruptcy')) return;
  if (!maybeCooldown(state, 'bankruptcy', 4, state.clock.tick)) return;
  const distressed = Object.values(state.world.companies).filter(
    (company) =>
      company.status === 'active' &&
      (company.distressMonths ?? 0) >= 5 &&
      (company.equity ?? 0) < company.assets * 0.16,
  );
  if (!distressed.length) return;
  const target = rng.weighted(distressed, (company) => 1 + (company.distressMonths ?? 0) / 3);
  if (!target) return;
  liquidateCompany(state, target, rng);
}

export function liquidateCompany(state, company, rng) {
  if (!company || company.status !== 'active') return false;
  const group = state.world.groups[company.groupId];
  company.status = 'bankrupt';
  company.valuation = 0;
  company.bankruptTick = state.clock.tick;
  company.cash = 0;
  if (group) {
    group.companyIds = group.companyIds.filter((companyId) => companyId !== company.id);
    group.news = group.news ?? [];
  }
  state.world.stats.bankruptcies = (state.world.stats.bankruptcies ?? 0) + 1;
  pushEvent(state, {
    type: 'bankruptcy',
    severity: 'negative',
    headline: `${company.name}进入清算程序`,
    body: `${company.name}在连续亏损后未能完成债务重组，资产将由债权人接管。${group ? `${group.name}失去了一家子公司，集团需要重新评估资本结构。` : ''}`,
    tags: ['企业破产', INDUSTRY_BY_ID[company.industryId]?.shortName ?? '企业'],
    groupIds: group ? [group.id] : [],
    companyIds: [company.id],
    countryIds: [company.countryId],
    industryIds: [company.industryId],
  });
  return true;
}

/**
 * 月度事件滚动。按设置中的八项频率掷骰；每个事件类型拥有独立冷却，
 * 防止在一个月内连续爆发同类冲击。
 */
export function rollMonthlyEvents(state, rng) {
  expireEffects(state);
  state.world.eventState = state.world.eventState ?? { cooldowns: {}, lastCrisisYear: null };
  state.world.effects = state.world.effects ?? [];
  const rates = state.config.eventRates ?? {};
  const checks = [
    ['techBreakthrough', 0.075, triggerTechBreakthrough],
    ['industryBoom', 0.08, triggerIndustryBoom],
    ['economicCrisis', 0.025, triggerCrisis],
    ['corruption', 0.055, triggerCorruption],
    ['policyChange', 0.07, triggerPolicyChange],
    ['tradeConflict', 0.04, triggerTradeConflict],
    ['acquisition', 0.065, triggerAcquisitionOpportunity],
    ['bankruptcy', 0.045, triggerBankruptcy],
  ];
  const difficulty = DIFFICULTY_BY_ID[state.config.basic.difficulty] ?? DIFFICULTY_BY_ID.standard;
  for (const [key, baseChance, trigger] of checks) {
    const difficultyMultiplier = key === 'economicCrisis' ? difficulty.crisisFrequency : 1;
    const chance = actionChanceMonthly(baseChance, (rates[key] ?? 1) * difficultyMultiplier);
    if (rng.next() < chance) trigger(state, rng);
  }
  const extraChecks = [
    ['industryBoom', 0.032, triggerResourceShock],
    ['economicCrisis', 0.026, triggerRegionalRecession],
    ['corruption', 0.026, triggerManagementTurnover],
  ];
  for (const [rateKey, baseChance, trigger] of extraChecks) {
    const multiplier = rateKey === 'economicCrisis' ? difficulty.crisisFrequency : 1;
    const chance = actionChanceMonthly(baseChance, (rates[rateKey] ?? 1) * multiplier);
    if (rng.next() < chance) trigger(state, rng);
  }
  // 主动把长期无人接盘的资产曝光一次，避免玩家错过机会。
  for (const company of Object.values(state.world.companies)) {
    if (company.forSale && state.clock.tick - company.forSaleSinceTick > 12 * 30) {
      company.forSale = false;
      company.askingPrice = null;
    }
  }
  return state.world.events;
}

export function triggerMarketOpportunityForPlayer(state, industryId, countryId) {
  const country = COUNTRY_BY_ID[countryId];
  if (!country) return;
  pushEvent(state, {
    type: 'market',
    severity: 'positive',
    headline: `${country.name}的${INDUSTRY_BY_ID[industryId]?.shortName ?? '市场'}出现供给缺口`,
    body: '本地需求增长快于产能扩张，价格与渠道机会正在打开。',
    tags: ['市场机会', country.name],
    countryIds: [countryId],
    industryIds: [industryId],
  });
}

export function eventSummary(state) {
  const events = state.world.events ?? [];
  return {
    unread: events.filter((event) => !event.read).length,
    last: events[0] ?? null,
    total: events.length,
  };
}
