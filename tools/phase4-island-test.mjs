/**
 * 好丽友岛战争与产品区域偏好测试。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { actionBuildCompany } from '../src/sim/actions.js';
import { islandCompanies, supportHaoliyouWar, warSummary } from '../src/sim/haoliyou.js';
import { productPreference, productForCompany, topProductPreferences } from '../src/data/products.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const state = generateWorld(createDefaultConfig({ presetId: 'sandbox', seed: 'HAOLIYOU-TEST' }));
const group = state.world.groups[state.player.groupId];
check(Object.keys(state.world.regions).length === 22, 'world must contain 22 regions including the island');
check(state.world.regions['haoliyou-island']?.contested === true, 'Haoliyou Island must be contested');
check(state.world.haoliyou?.nextWarTick === 1080, 'first war should be scheduled after three years');
check(topProductPreferences('zhuzhu-greenfield', 4).some((product) => product.id === 'carrot'), 'Zhuzhu should prefer carrots');
check(topProductPreferences('niulanxi-valley', 4).some((product) => product.id === 'wine'), 'Niulanxi should prefer wine');
check(productPreference('zhuzhu-greenfield', 'carrot') > productPreference('niulanxi-valley', 'carrot'), 'product preference must vary by region');
check(Object.values(state.world.companies).some((company) => productForCompany(company)), 'companies must have concrete products');

group.cash = 120;
state.player.board.confidence = 90;
const build = actionBuildCompany(state, {
  countryId: 'guguji',
  regionId: 'haoliyou-island',
  industryId: 'food',
  scale: 'small',
});
check(build.ok, `island company should be buildable: ${build.message}`);
createEngine(state).advanceDays(120);
const island = islandCompanies(state);
check(island.length === 1, 'island company must appear after construction');
check(island[0]?.regionId === 'haoliyou-island', 'island company must keep contested region');

const warEngine = createEngine(state);
warEngine.advanceDays(960);
check(warSummary(state).active === true, 'war should start after three years');
check(supportHaoliyouWar(state, 'zhuzhu', 5).ok, 'player should be able to fund a side');
state.world.haoliyou.support.zhuzhu = 900;
const assetsBefore = island[0].assets;
warEngine.advanceDays(90);
check(warSummary(state).active === false, 'war should resolve');
check(warSummary(state).ownerCountryId === 'zhuzhu', 'forced support should produce a Zhuzhu victory');
check(island[0].assets >= assetsBefore * 0.9, 'player backing the winner should exempt island assets');

const seizureState = generateWorld(createDefaultConfig({ presetId: 'sandbox', seed: 'HAOLIYOU-SEIZE' }));
const seizureGroup = seizureState.world.groups[seizureState.player.groupId];
seizureGroup.cash = 120;
seizureState.player.board.confidence = 90;
actionBuildCompany(seizureState, { countryId: 'guguji', regionId: 'haoliyou-island', industryId: 'food', scale: 'small' });
createEngine(seizureState).advanceDays(120);
const seizureCompany = islandCompanies(seizureState)[0];
const beforeSeizure = seizureCompany.assets;
const seizureEngine = createEngine(seizureState);
seizureEngine.advanceDays(960);
seizureState.world.haoliyou.support.zhuzhu = 900;
seizureEngine.advanceDays(90);
check(seizureCompany.assets < beforeSeizure, 'losing-side island assets should be seized');
check(seizureCompany.seizureLoss > 0, 'seizure should be recorded on the company');

console.log(JSON.stringify({
  summary: {
    failures: failures.length,
    regionCount: Object.keys(state.world.regions).length,
    products: Object.values(state.world.companies).filter((company) => company.productId).length,
    firstWarOwner: state.world.haoliyou.history[0]?.winner,
    seizedLoss: seizureCompany.seizureLoss,
  },
  failures,
}, null, 2));
if (failures.length) process.exit(1);
