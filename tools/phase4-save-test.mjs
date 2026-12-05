/**
 * 存档往返：规则、速度、决策、家族、自动化、企业、AI 状态与历史。
 */
import { createDefaultConfig } from '../src/data/settings.js';
import { generateWorld } from '../src/generation/worldgen.js';
import { createEngine } from '../src/sim/engine.js';
import { saveGame, loadGame, exportSaveJson, importSaveJson, deleteSave } from '../src/sim/save.js';
import { pendingDecisionEvents, resolveDecisionEvent } from '../src/sim/decisions.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const state = generateWorld(createDefaultConfig({ seed: 'SAVE-IV', presetId: 'sandbox', guideMode: true }));
state.clock.speed = 4;
createEngine(state).advanceDays(95);
const firstDecision = pendingDecisionEvents(state)[0];
if (firstDecision) resolveDecisionEvent(state, firstDecision.id, firstDecision.definitionId === 'inauguration' ? 'steady' : 'a');
const group = state.world.groups[state.player.groupId];
const companyIds = [...group.companyIds];
const decisionCount = state.world.decisionEvents?.length ?? 0;
const familyHeir = state.player.family.heirId;
const automationLevel = state.player.automation.group.level;
const save = saveGame(state, { id: 'save-test', label: '测试存档' });
const loaded = save.ok ? loadGame('save-test') : { ok: false, message: save.message };
const json = exportSaveJson(state);
const imported = importSaveJson(json);
deleteSave('save-test');

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
check(save.ok, 'save should succeed');
check(loaded.ok, `load should succeed: ${loaded.message}`);
if (loaded.ok) {
  const restored = loaded.state;
  check(restored.config.basic.seed === 'SAVE-IV', 'seed must survive save');
  check(restored.config.basic.guideMode === true, 'guide mode must survive save');
  check(restored.clock.speed === 4, 'saved game speed must survive');
  check(restored.player.guide?.active === true, 'guide state must survive save');
  check(restored.world.decisionEvents?.length === decisionCount, 'pending decisions must survive save');
  check(restored.world.decisionLog?.length >= 1, 'decision history must survive save');
  check(restored.player.family?.heirId === familyHeir, 'family heir must survive save');
  check(restored.player.family?.members?.length > 0, 'family members must survive save');
  check(restored.player.automation?.group?.level === automationLevel, 'automation level must survive save');
  check(restored.world.groups[restored.player.groupId].companyIds.length === companyIds.length, 'company ownership must survive save');
  check(Object.keys(restored.world.companies).length === Object.keys(state.world.companies).length, 'company registry must survive save');
  check(Object.keys(restored.world.groups).length === Object.keys(state.world.groups).length, 'AI groups must survive save');
  check(restored.world.groups[restored.player.groupId].history?.length > 0, 'history must survive save');
  const before = state.clock.tick;
  createEngine(restored).advanceDays(35);
  check(restored.clock.tick === before + 35, 'loaded world must continue advancing');
}
check(imported.ok, `JSON import should succeed: ${imported.message}`);
if (imported.ok) check(imported.state.config.basic.seed === 'SAVE-IV', 'imported state keeps seed');

console.log(JSON.stringify({ summary: { save: save.ok, load: loaded.ok, import: imported.ok, failures: failures.length }, failures }, null, 2));
if (failures.length) process.exit(1);
