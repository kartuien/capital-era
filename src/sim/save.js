/**
 * 存档与导出。
 * 存档必须保存完整的新世界规则（config）、随机数状态和所有经济实体，
 * 以便读档后继续复现同一条时间线。
 */
import { migratePhaseTwo } from './institutions.js';

const STORAGE_PREFIX = 'capital-era.save.';
const SAVE_INDEX_KEY = 'capital-era.save-index.v1';
const AUTOSAVE_ID = 'autosave';
export const SAVE_VERSION = 2;

function safeLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readIndex() {
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(SAVE_INDEX_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(index) {
  const storage = safeLocalStorage();
  if (!storage) return;
  storage.setItem(SAVE_INDEX_KEY, JSON.stringify(index));
}

function makeSaveId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `save-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildSaveRecord(state, options = {}) {
  return {
    saveVersion: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    label: options.label ?? state.config?.basic?.gameName ?? '资本时代',
    gameId: state.gameId,
    createdAt: state.createdAt,
    clock: state.clock,
    speed: state.clock.speed ?? 0,
    playerGroupName: state.world?.groups?.[state.player?.groupId]?.name,
    config: state.config,
    state,
  };
}

export function serializeState(state) {
  return JSON.stringify(buildSaveRecord(state), null, 0);
}

export function saveGame(state, options = {}) {
  const storage = safeLocalStorage();
  if (!storage) return { ok: false, message: '当前环境不支持本地存档。' };
  const id = options.id ?? makeSaveId();
  const record = buildSaveRecord(state, options);
  try {
    storage.setItem(`${STORAGE_PREFIX}${id}`, JSON.stringify(record));
    const index = readIndex().filter((item) => item.id !== id);
    index.unshift({
      id,
      label: record.label,
      gameId: record.gameId,
      savedAt: record.savedAt,
      year: record.clock?.year,
      month: record.clock?.month,
      speed: record.speed ?? record.clock?.speed ?? 0,
      groupName: record.playerGroupName,
      config: record.config,
      isAutosave: id === AUTOSAVE_ID,
    });
    writeIndex(index.slice(0, 24));
    return { ok: true, id, message: '存档已保存。' };
  } catch (error) {
    return { ok: false, message: `保存失败：${error?.message ?? error}` };
  }
}

export function saveAutosave(state) {
  return saveGame(state, { id: AUTOSAVE_ID, label: '自动存档' });
}

export function listSaves() {
  const storage = safeLocalStorage();
  if (!storage) return [];
  return readIndex().filter((item) => Boolean(storage.getItem(`${STORAGE_PREFIX}${item.id}`)));
}

export function loadGame(id) {
  const storage = safeLocalStorage();
  if (!storage) return { ok: false, message: '当前环境不支持本地存档。' };
  const raw = storage.getItem(`${STORAGE_PREFIX}${id}`);
  if (!raw) return { ok: false, message: '找不到这条存档。' };
  try {
    const parsed = JSON.parse(raw);
    return validateLoadedState(parsed);
  } catch (error) {
    return { ok: false, message: `存档损坏：${error?.message ?? error}` };
  }
}

export function deleteSave(id) {
  const storage = safeLocalStorage();
  if (!storage) return { ok: false, message: '当前环境不支持本地存档。' };
  storage.removeItem(`${STORAGE_PREFIX}${id}`);
  writeIndex(readIndex().filter((item) => item.id !== id));
  return { ok: true, message: '存档已删除。' };
}

export function validateLoadedState(record) {
  if (!record || typeof record !== 'object') return { ok: false, message: '存档格式无效。' };
  if (!record.state || !record.state.config || !record.state.world) {
    return { ok: false, message: '存档缺少世界数据。' };
  }
  if (record.saveVersion > SAVE_VERSION) {
    return { ok: false, message: '该存档来自更新版本的游戏，请升级后再读取。' };
  }
  let state;
  try {
    state = migratePhaseTwo(record.state);
  } catch (error) {
    return { ok: false, message: `存档版本迁移失败：${error?.message ?? error}` };
  }
  state.clock = {
    ...state.clock,
    speed: [1, 2, 4].includes(record.speed ?? state.clock.speed) ? (record.speed ?? state.clock.speed) : 1,
    paused: true,
    ended: state.clock.tick >= state.clock.totalTicks,
  };
  state.meta = state.meta ?? {};
  state.meta.lastLoadedAt = new Date().toISOString();
  return {
    ok: true,
    state,
    metadata: {
      label: record.label,
      savedAt: record.savedAt,
      playerGroupName: record.playerGroupName,
    },
  };
}

/** 导出为可下载的 JSON 字符串。 */
export function exportSaveJson(state) {
  return JSON.stringify(buildSaveRecord(state, { label: `${state.config.basic.gameName} · 导出` }), null, 2);
}

/** 导入 JSON；兼容直接导入 state 或完整 save record。 */
export function importSaveJson(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed?.state && parsed?.config) return validateLoadedState(parsed);
    if (parsed?.config && parsed?.world) {
      return validateLoadedState({
        saveVersion: SAVE_VERSION,
        savedAt: new Date().toISOString(),
        label: parsed.config.basic?.gameName ?? '导入存档',
        state: parsed,
      });
    }
    return { ok: false, message: '不是有效的《资本时代》存档文件。' };
  } catch (error) {
    return { ok: false, message: `无法解析文件：${error?.message ?? error}` };
  }
}

export function autosaveSlotExists() {
  return Boolean(safeLocalStorage()?.getItem(`${STORAGE_PREFIX}${AUTOSAVE_ID}`));
}

export { AUTOSAVE_ID };
