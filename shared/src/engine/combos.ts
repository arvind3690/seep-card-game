/**
 * Subset-sum helpers used for captures, builds and absorption. Subsets of the loose floor are bigint bit masks
 * over the loose-card array, so any floor size works.
 */

const BITS: readonly bigint[] = Array.from({ length: 64 }, (_, i) => 1n << BigInt(i));

export function bit(i: number): bigint {
  return BITS[i] ?? 1n << BigInt(i);
}

export function fullMask(n: number): bigint {
  return (1n << BigInt(n)) - 1n;
}

export function maskIndices(mask: bigint, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) if ((mask & bit(i)) !== 0n) out.push(i);
  return out;
}

/** True if some (possibly empty when target is 0) sub-multiset of `values` sums to `target`. */
export function hasSubsetSum(values: readonly number[], target: number): boolean {
  if (target < 0) return false;
  if (target === 0) return true;
  // Bitset of reachable sums. Targets are house/capture values (≤ 13), far below 31 bits.
  const limit = 2 ** (target + 1) - 1;
  let reach = 1;
  for (const v of values) {
    if (v > 0 && v <= target) reach = (reach | (reach << v)) & limit;
    if (((reach >>> target) & 1) === 1) return true;
  }
  return false;
}

/** All index subsets (as masks) of `values`, restricted to `pool`, whose values sum exactly to `target` (> 0). */
export function subsetMasks(values: readonly number[], target: number, pool: bigint): bigint[] {
  const idx: number[] = [];
  const vals: number[] = [];
  values.forEach((v, i) => {
    if ((pool & bit(i)) !== 0n && v > 0 && v <= target) {
      idx.push(i);
      vals.push(v);
    }
  });
  const out: bigint[] = [];
  if (target <= 0) return out;
  const rec = (start: number, sum: number, mask: bigint): void => {
    for (let j = start; j < idx.length; j++) {
      const next = sum + (vals[j] as number);
      if (next > target) continue;
      const m = mask | bit(idx[j] as number);
      if (next === target) out.push(m);
      else rec(j + 1, next, m);
    }
  };
  rec(0, 0, 0n);
  return out;
}

/**
 * Enumerates collections of pairwise-disjoint `sets` that can be added on top of `base`.
 * Returns a map from each reachable union mask (including `base` itself) to one list of sets producing it.
 * With `maximalOnly`, only unions to which no further disjoint set can be added are returned.
 */
export function packings(
  sets: readonly bigint[],
  base: bigint,
  maximalOnly: boolean,
): Map<bigint, bigint[]> {
  const seen = new Set<bigint>();
  const results = new Map<bigint, bigint[]>();
  const stack: Array<[bigint, bigint[]]> = [[base, []]];
  while (stack.length > 0) {
    const [mask, path] = stack.pop() as [bigint, bigint[]];
    if (seen.has(mask)) continue;
    seen.add(mask);
    let extended = false;
    for (const s of sets) {
      if ((s & mask) === 0n) {
        extended = true;
        const next = mask | s;
        if (!seen.has(next)) stack.push([next, [...path, s]]);
      }
    }
    if (!maximalOnly || !extended) results.set(mask, path);
  }
  return results;
}

/** Can every value be grouped into groups that each sum exactly to `target`? (Empty input → true.) */
export function canPartition(values: readonly number[], target: number): boolean {
  if (values.length === 0) return true;
  if (target <= 0) return false;
  let total = 0;
  for (const v of values) {
    if (v <= 0 || v > target) return false;
    total += v;
  }
  if (total % target !== 0) return false;
  const vals = [...values].sort((a, b) => b - a);
  const used = vals.map(() => false);

  const fillGroups = (): boolean => {
    const first = used.indexOf(false);
    if (first === -1) return true;
    used[first] = true;
    const ok = fillRest(target - (vals[first] as number), first + 1);
    used[first] = false;
    return ok;
  };

  const fillRest = (remaining: number, start: number): boolean => {
    if (remaining === 0) return fillGroups();
    let previous = -1;
    for (let i = start; i < vals.length; i++) {
      const v = vals[i] as number;
      if (used[i] || v > remaining || v === previous) continue;
      previous = v;
      used[i] = true;
      const ok = fillRest(remaining - v, i + 1);
      used[i] = false;
      if (ok) return true;
    }
    return false;
  };

  return fillGroups();
}

/**
 * Can `values` be split into one group summing to `first` (empty when `first` is 0) plus any number of groups
 * each summing to `target`?
 */
export function canSplit(values: readonly number[], first: number, target: number): boolean {
  if (first < 0) return false;
  if (first === 0) return canPartition(values, target);
  const all = fullMask(values.length);
  for (const mask of subsetMasks(values, first, all)) {
    const rest = values.filter((_, i) => (mask & bit(i)) === 0n);
    if (canPartition(rest, target)) return true;
  }
  return false;
}
