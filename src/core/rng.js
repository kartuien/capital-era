/**
 * 可复现的种子随机数。
 * 世界生成只使用本模块，禁止直接调用 Math.random()，否则同一种子
 * 无法生成相同的初始世界。
 */

/** cyrb53：稳定、快速、跨平台的字符串哈希。 */
export function hashString(input) {
  const text = String(input);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** 将任意种子、标签组合成新的稳定种子。 */
export function deriveSeed(seed, label = '') {
  return hashString(`${seed}::${label}`);
}

export class RNG {
  /**
   * @param {string|number} seed
   * @param {string} [label]
   */
  constructor(seed, label = '') {
    const numeric = typeof seed === 'number' ? seed >>> 0 : deriveSeed(seed, label);
    this.initialSeed = numeric >>> 0;
    this.state = this.initialSeed;
  }

  /** mulberry32 的 uint32 输出。 */
  uint32() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  }

  /** [0, 1) */
  next() {
    return this.uint32() / 4294967296;
  }

  /** [min, max) 浮点数 */
  range(min, max) {
    return min + (max - min) * this.next();
  }

  /** [min, max] 整数 */
  int(min, max) {
    if (max < min) [min, max] = [max, min];
    return Math.floor(this.range(min, max + 1));
  }

  bool(probability = 0.5) {
    return this.next() < probability;
  }

  pick(list) {
    if (!list?.length) return undefined;
    return list[Math.floor(this.next() * list.length)];
  }

  picks(list, count) {
    const pool = [...list];
    const result = [];
    while (pool.length && result.length < count) {
      result.push(pool.splice(Math.floor(this.next() * pool.length), 1)[0]);
    }
    return result;
  }

  shuffle(list) {
    const copy = [...list];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(this.next() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  weighted(items, weightAccessor = (item) => item.weight) {
    if (!items?.length) return undefined;
    const weights = items.map((item) => Math.max(0, Number(weightAccessor(item)) || 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (total <= 0) return this.pick(items);
    let cursor = this.next() * total;
    for (let index = 0; index < items.length; index += 1) {
      cursor -= weights[index];
      if (cursor <= 0) return items[index];
    }
    return items.at(-1);
  }

  /** 近似标准正态分布。 */
  normal(mean = 0, deviation = 1) {
    const u1 = Math.max(this.next(), Number.EPSILON);
    const u2 = this.next();
    return mean + Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * deviation;
  }

  /** 0-1 之间的平滑噪声。 */
  jitter(amount = 0.08) {
    return 1 + (this.next() * 2 - 1) * amount;
  }

  fork(label) {
    return new RNG(this.state, label);
  }

  snapshot() {
    return { initialSeed: this.initialSeed, state: this.state };
  }

  restore(snapshot) {
    this.initialSeed = snapshot.initialSeed >>> 0;
    this.state = snapshot.state >>> 0;
  }
}

/** 生成人类可读的随机种子，只在新建世界时使用。 */
export function createSeed(prefix = 'CE') {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const cryptoSource =
    typeof globalThis.crypto?.getRandomValues === 'function' ? globalThis.crypto : null;
  if (cryptoSource) {
    const bytes = new Uint8Array(6);
    cryptoSource.getRandomValues(bytes);
    for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  } else {
    for (let index = 0; index < 6; index += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `${prefix}-${suffix}`;
}
