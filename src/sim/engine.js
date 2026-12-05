/**
 * 游戏时间引擎。
 * ------------------------------------------------------------------
 * 1 个 tick = 1 个游戏日；进入新的月份时执行完整月度结算。
 * 时间引擎只负责调度，不实现任何经济公式。UI 可通过事件订阅变化。
 *
 * 事件：
 * - tick  {clock}
 * - month {clock, decisions, completedProjects}
 * - ended {clock, reason}
 * - speed {speed, paused}
 */
import { RNG } from '../core/rng.js';
import {
  advanceClock,
  intervalForSpeed,
  setClockSpeed,
  toggleClockPause,
} from '../core/date.js';
import { runEconomyMonth } from './economy.js';
import { advanceProjects } from './projects.js';
import { runAIMonth } from './ai.js';
import { runPlayerAutomation } from './automation.js';
import { runDecisionEventsMonth } from './decisions.js';
import { runHaoliyouMonth } from './haoliyou.js';
import { runStockMarketMonth } from './trading.js';
import { rollMonthlyEvents } from './events.js';
import { runFamilyYear } from './family.js';

export class GameEngine {
  constructor(state, options = {}) {
    this.state = state;
    this.listeners = new Map();
    this.accumulator = 0;
    this.lastTimestamp = null;
    this.timer = null;
    this.onMonth = options.onMonth ?? null;
    this.onEnd = options.onEnd ?? null;
    this.running = false;
    this.rng = new RNG();
    if (state.meta?.rngState) this.rng.restore(state.meta.rngState);
  }

  on(eventName, listener) {
    if (!this.listeners.has(eventName)) this.listeners.set(eventName, new Set());
    this.listeners.get(eventName).add(listener);
    return () => this.off(eventName, listener);
  }

  off(eventName, listener) {
    this.listeners.get(eventName)?.delete(listener);
  }

  emit(eventName, payload) {
    for (const listener of this.listeners.get(eventName) ?? []) {
      try {
        listener(payload);
      } catch (error) {
        console.error(`[engine] ${eventName} listener failed`, error);
      }
    }
  }

  ensureLoop() {
    if (this.timer) return;
    this.lastTimestamp = null;
    this.accumulator = 0;
    this.timer = setInterval(() => {
      this.pump(typeof performance !== 'undefined' ? performance.now() : Date.now());
    }, 40);
  }

  stopLoop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.lastTimestamp = null;
    this.accumulator = 0;
  }

  get isPlaying() {
    return this.state.clock.speed > 0 && !this.state.clock.ended;
  }

  start() {
    if (this.state.clock.ended) return false;
    if (this.state.clock.speed === 0) {
      this.state.clock = toggleClockPause(this.state.clock);
    }
    this.ensureLoop();
    this.emit('speed', { speed: this.state.clock.speed, paused: false });
    return true;
  }

  pause() {
    this.state.clock = { ...this.state.clock, speed: 0, paused: true };
    this.accumulator = 0;
    this.emit('speed', { speed: 0, paused: true });
  }

  toggle() {
    if (this.state.clock.ended) return;
    if (this.isPlaying) {
      this.pause();
    } else {
      this.start();
    }
  }

  setSpeed(speed) {
    if (this.state.clock.ended) return;
    this.state.clock = setClockSpeed(this.state.clock, speed);
    if (speed > 0) this.ensureLoop();
    this.accumulator = 0;
    this.emit('speed', { speed, paused: speed === 0 });
  }

  /**
   * 由计时器或测试驱动。deltaMs 为距上一次的真实毫秒数。
   * 一帧最多推进 3 天，避免后台标签页恢复后瞬间跳过大量结算。
   */
  pump(now = Date.now()) {
    if (!this.isPlaying) {
      this.lastTimestamp = now;
      return;
    }
    if (this.lastTimestamp == null) this.lastTimestamp = now;
    const delta = Math.max(0, Math.min(now - this.lastTimestamp, 1000));
    this.lastTimestamp = now;
    this.accumulator += delta;
    const interval = intervalForSpeed(this.state.clock.speed);
    let steps = 0;
    while (this.accumulator >= interval && steps < 3 && !this.state.clock.ended) {
      this.accumulator -= interval;
      this.advanceDay();
      steps += 1;
    }
  }

  advanceDay() {
    if (this.state.clock.ended) return;
    const previous = this.state.clock;
    this.state.clock = advanceClock(previous, 1);
    this.emit('tick', { clock: this.state.clock, previous });
    if (this.state.clock.tick % 30 === 0 && this.state.clock.tick > 0) {
      this.closeMonth();
    }
    if (this.state.clock.ended) this.finishGame();
  }

  closeMonth() {
    const state = this.state;
    try {
      const completedProjects = advanceProjects(state);
      const marketResult = runEconomyMonth(state, { rng: this.rng });
      runStockMarketMonth(state, this.rng);
      const aiResult = runAIMonth(state, this.rng);
      const automationResult = runPlayerAutomation(state, this.rng);
      runHaoliyouMonth(state, this.rng);
      runDecisionEventsMonth(state, this.rng);
      rollMonthlyEvents(state, this.rng);
      let familyOutcomes = [];
      if (state.clock.month === 1) {
        familyOutcomes = runFamilyYear(state, this.rng);
      }
      state.meta.rngState = this.rng.snapshot();
      state.meta.lastPlayedAt = new Date().toISOString();
      this.emit('month', {
        clock: state.clock,
        completedProjects,
        decisions: aiResult?.decisions ?? 0,
        automationResult,
        marketResult,
        familyOutcomes,
      });
      this.onMonth?.(state, { completedProjects, marketResult });
    } catch (error) {
      console.error('[engine] monthly settlement failed', error);
      this.pause();
      state.world.lastError = String(error?.message ?? error);
      this.emit('error', { error });
    }
  }

  finishGame() {
    this.pause();
    this.stopLoop();
    this.emit('ended', { clock: this.state.clock, reason: 'scenario-complete' });
    this.onEnd?.(this.state);
  }

  /** 仅供自动化测试与调试；按天推进，并触发所有月度结算。 */
  advanceDays(days, { onMonth } = {}) {
    const completed = [];
    for (let index = 0; index < days; index += 1) {
      if (this.state.clock.ended) break;
      this.advanceDay();
      if (this.state.clock.tick % 30 === 0) completed.push(this.state.clock.tick);
    }
    onMonth?.(completed);
    return this.state.clock;
  }

  destroy() {
    this.stopLoop();
    this.listeners.clear();
  }
}

export function createEngine(state, options = {}) {
  return new GameEngine(state, options);
}
