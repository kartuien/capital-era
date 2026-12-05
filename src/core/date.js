/**
 * 游戏日历：采用 360 日制（12 月 × 30 日），让月度结算和年度报表
 * 与真实日历直觉一致，同时避免闰年等无关复杂度。
 */
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;
export const SPEEDS = Object.freeze([0, 1, 2, 4]);
export const DAY_MS_BASE = 260;

export function totalTicksForYears(durationYears) {
  return Math.max(1, Math.round(durationYears * DAYS_PER_YEAR));
}

export function dayOfYear(month, day) {
  return (month - 1) * DAYS_PER_MONTH + day;
}

export function dateAtTick(startYear, tick) {
  const safeTick = Math.max(0, Math.floor(tick));
  const yearOffset = Math.floor(safeTick / DAYS_PER_YEAR);
  const withinYear = safeTick % DAYS_PER_YEAR;
  return {
    year: startYear + yearOffset,
    month: Math.floor(withinYear / DAYS_PER_MONTH) + 1,
    day: (withinYear % DAYS_PER_MONTH) + 1,
    dayOfYear: withinYear + 1,
  };
}

export function createClock(startYear, durationYears, options = {}) {
  const totalTicks = totalTicksForYears(durationYears);
  return {
    tick: 0,
    year: startYear,
    month: 1,
    day: 1,
    dayOfYear: 1,
    startYear,
    durationYears,
    totalTicks,
    speed: options.speed ?? 0,
    paused: options.paused ?? true,
    ended: false,
    lastAdvancedAt: null,
    elapsedSinceTickMs: 0,
  };
}

export function advanceClock(clock, days = 1) {
  if (clock.ended) return clock;
  const nextTick = Math.min(clock.totalTicks, clock.tick + days);
  const { year, month, day, dayOfYear } = dateAtTick(clock.startYear, nextTick);
  return {
    ...clock,
    tick: nextTick,
    year,
    month,
    day,
    dayOfYear,
    ended: nextTick >= clock.totalTicks,
    speed: nextTick >= clock.totalTicks ? 0 : clock.speed,
    paused: nextTick >= clock.totalTicks ? true : clock.paused,
  };
}

export function setClockSpeed(clock, speed) {
  if (!SPEEDS.includes(speed)) return clock;
  if (clock.ended) return { ...clock, speed: 0, paused: true };
  return {
    ...clock,
    speed,
    paused: speed === 0,
  };
}

export function toggleClockPause(clock) {
  if (clock.ended) return clock;
  if (clock.speed === 0) return { ...clock, speed: 1, paused: false };
  return { ...clock, speed: 0, paused: true };
}

export function isMonthStart(clock) {
  return clock.day === 1;
}

export function isYearStart(clock) {
  return clock.month === 1 && clock.day === 1;
}

export function formatGameDate(clock, format = 'full') {
  const month = String(clock.month).padStart(2, '0');
  const day = String(clock.day).padStart(2, '0');
  if (format === 'short') return `${clock.year}.${month}`;
  if (format === 'month') return `${clock.year} 年 ${clock.month} 月`;
  if (format === 'archive') return `${clock.year}-${month}-${day}`;
  return `${clock.year} 年 ${clock.month} 月 ${clock.day} 日`;
}

export function seasonOf(month) {
  if (month >= 3 && month <= 5) return '春';
  if (month >= 6 && month <= 8) return '夏';
  if (month >= 9 && month <= 11) return '秋';
  return '冬';
}

export function progressOf(clock) {
  return Math.max(0, Math.min(1, clock.tick / Math.max(1, clock.totalTicks)));
}

export function yearsElapsed(clock) {
  return clock.tick / DAYS_PER_YEAR;
}

export function intervalForSpeed(speed) {
  if (speed <= 0) return Infinity;
  return DAY_MS_BASE / speed;
}
