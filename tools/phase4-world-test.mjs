/**
 * 随机世界生成验收：同种子可复现、不同种子有差异、经济结构合理。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { COUNTRIES } from '../src/data/countries.js';
import { REGIONS } from '../src/data/regions.js';
import { generateWorld } from '../src/generation/worldgen.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const scenarios = [
  { seed: 'WORLD-A', presetId: 'standard', groups: 3, start: 'small' },
  { seed: 'WORLD-B', presetId: 'sandbox', groups: 4, start: 'medium' },
  { seed: 'WORLD-C', presetId: 'capitalWar', groups: 5, start: 'large' },
  { seed: 'WORLD-D', presetId: 'deepEconomy', groups: 3, start: 'medium' },
  { seed: 'WORLD-E', presetId: 'challenge', groups: 4, start: 'small' },
];

function snapshot(state) {
  return JSON.stringify({
    groups: Object.values(state.world.groups).map((group) => [group.id, Math.round(group.valuation * 100), group.companyIds.length, group.countryId]),
    companies: Object.values(state.world.companies).map((company) => [company.id, company.name, Math.round(company.assets * 100), Math.round((company.marketShare ?? 0) * 10000)]),
    regions: Object.values(state.world.regions).map((region) => [region.id, Math.round(region.gdp * 100), Math.round(region.population * 100)]),
  });
}

const generated = [];
for (const scenario of scenarios) {
  const config = createDefaultConfig({
    seed: scenario.seed,
    presetId: scenario.presetId,
    startSize: scenario.start,
    aiCount: scenario.groups,
    guideMode: scenario.seed === 'WORLD-B',
    minimalMode: scenario.seed === 'WORLD-C',
  });
  config.ai.groupsPerCountry = scenario.groups;
  const first = generateWorld(config);
  const second = generateWorld(config);
  const groups = Object.values(first.world.groups);
  const aiGroups = groups.filter((group) => !group.isPlayer);
  const companies = Object.values(first.world.companies);
  const player = first.world.groups[first.player.groupId];
  const aiCompanyCount = companies.filter((company) => !company.isPlayerOwned).length;
  const valuations = groups.map((group) => group.valuation);
  const shares = companies.map((company) => company.marketShare ?? 0);
  generated.push({ scenario, companyCount: companies.length, aiCompanyCount, groupCount: groups.length });

  check(snapshot(first) === snapshot(second), `${scenario.seed} 同种子必须复现同一世界`);
  check(Object.keys(first.world.countries).length === 7, `${scenario.seed} 必须有 7 国`);
  check(Object.keys(first.world.regions).length === 22, `${scenario.seed} 必须有 22 区域（含好丽友岛）`);
  check(Object.keys(first.world.markets).length === 70, `${scenario.seed} 必须有 70 个国家 × 产业市场`);
  check(groups.length === scenario.groups * 7 + 1, `${scenario.seed} AI 集团数量必须匹配配置`);
  check(aiGroups.every((group) => group.companyIds.length >= 1), `${scenario.seed} 每个 AI 集团至少拥有一家企业`);
  check(companies.length >= 30 && companies.length <= 140, `${scenario.seed} 企业数量应在合理范围`);
  check(aiCompanyCount >= 25, `${scenario.seed} AI 企业数量应足够形成竞争`);
  check(valuations.every((value) => Number.isFinite(value) && value > 0), `${scenario.seed} 集团估值必须为正且有限`);
  check(companies.every((company) => Number.isFinite(company.assets) && company.assets >= 0), `${scenario.seed} 企业资产必须非负`);
  check(companies.every((company) => Number.isFinite(company.cash) && company.cash >= 0), `${scenario.seed} 企业现金必须非负`);
  check(shares.every((share) => Number.isFinite(share) && share >= 0 && share <= 1), `${scenario.seed} 市场份额必须在 0–100%`);
  check(player.valuation > 0 && player.companyIds.length > 0, `${scenario.seed} 玩家集团必须有初始企业`);
  check(REGIONS.every((region) => Number.isFinite(first.world.regions[region.id]?.gdp) && first.world.regions[region.id].gdp > 0), `${scenario.seed} 每个区域必须有正 GDP`);
  check(COUNTRIES.every((country) => Number.isFinite(first.world.countries[country.id]?.gdp)), `${scenario.seed} 每个国家必须有 GDP`);
  check(first.config.basic.guideMode === (scenario.seed === 'WORLD-B'), `${scenario.seed} 向导开关必须写入 config`);
  check(first.config.basic.minimalMode === (scenario.seed === 'WORLD-C'), `${scenario.seed} 极简开关必须写入 config`);
  check(first.world.decisionEvents?.length === 1, `${scenario.seed} 开局应有一张引导决策牌`);
  check(first.player.guide?.active === first.config.basic.guideMode, `${scenario.seed} 向导状态必须与 config 一致`);
  check(first.player.family?.members?.length === config.basic.familySize, `${scenario.seed} 家族人数必须匹配配置`);
  check(aiGroups.every((group) => group.strategy?.focusIndustry), `${scenario.seed} AI 应有长期战略焦点`);
  check(new Set(aiGroups.map((group) => group.strategy?.focusIndustry)).size >= 2, `${scenario.seed} AI 不应使用完全相同战略`);
}

const valuations = generated.map((item) => item.companyCount);
check(new Set(valuations).size >= 2, '不同种子应生成不同企业规模');
check(new Set(generated.map((item) => item.aiCompanyCount)).size >= 2, '不同种子应生成不同 AI 企业数量');

console.log(JSON.stringify({ summary: { scenarios: generated, failures: failures.length }, failures }, null, 2));
if (failures.length) process.exit(1);
