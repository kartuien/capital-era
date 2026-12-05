/**
 * 可选机制门控：关闭的系统不应继续产生数据、事件或收益。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { runFamilyYear, trainFamilyMember } from '../src/sim/family.js';
import { actionBuyProperty, actionOpenFutures, actionProposeAlliance } from '../src/sim/actions.js';

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const config = createDefaultConfig({ presetId: 'sandbox', seed: 'RULES-IV' });
for (const id of Object.keys(config.rules.extended)) config.rules.extended[id] = false;
for (const id of Object.keys(config.rules.advanced)) config.rules.advanced[id] = false;
config.rules.extended.familySuccession = false;
config.rules.extended.realEstate = false;
config.rules.extended.futures = false;
config.rules.extended.stockMarket = false;
config.rules.extended.businessAlliances = false;
config.rules.extended.bankLoans = false;
config.rules.extended.internationalTrade = false;
const state = generateWorld(config);
const player = state.player;
const group = state.world.groups[player.groupId];

check(state.world.futures === undefined, '取消期货后不应生成期货市场数据');
check((player.holdings?.realEstate ?? []).length === 0, '取消房地产后不应有初始物业');
check(actionBuyProperty(state, { regionId: 'zhuzhu-greenfield', amount: 5 }).ok === false, '取消房地产后不能买入物业');
check(actionOpenFutures(state, { contractId: 'energy', direction: 'long', notional: 10 }).ok === false, '取消期货后不能开仓');
check(actionProposeAlliance(state, { targetGroupId: Object.keys(state.world.groups).find((id) => id !== player.groupId) }).ok === false, '取消商业联盟后不能提案');
const ageBefore = player.family.members[0].age;
const familyOutcomes = runFamilyYear(state, { next: () => 0.9, range: () => 0, bool: () => false, pick: (list) => list[0], int: () => 0 });
check(familyOutcomes.length === 0, '关闭家族传承后不运行年度家族事件');
check(player.family.members[0].age === ageBefore, '关闭家族传承后家族成员不应因模拟变老');
check(trainFamilyMember(state, player.family.members[0].id, 'management').ok === false, '关闭家族传承后不能培养继承人');
createEngine(state).advanceDays(360);
check(player.family.members[0].age === ageBefore, '关闭家族传承后年度推进不应改变年龄');
check(group.cash >= 0 && Number.isFinite(group.cash), '关闭可选金融系统后现金仍安全');

const enabled = generateWorld(createDefaultConfig({ presetId: 'sandbox', seed: 'RULES-ON' }));
check(Boolean(enabled.world.futures?.energy), '开启期货时应有期货合约');
check(actionOpenFutures(enabled, { contractId: 'energy', direction: 'long', notional: 10 }).ok, '开启期货时可以开仓');

console.log(JSON.stringify({ summary: { failures: failures.length }, failures }, null, 2));
if (failures.length) process.exit(1);
