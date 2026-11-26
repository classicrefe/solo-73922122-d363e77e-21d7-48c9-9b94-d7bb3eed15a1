/**
 * 交叉校验：用独立的「穷举切片」参考实现枚举所有可行刻度，
 * 与 src/core/packer 的记忆化求解结果在小规模随机场景上逐一比对。
 * 运行：npx tsx test/crosscheck.ts
 */
import { Packer, computeScales, mergeRanges } from '../src/core/packer.js';

interface P {
  w: number;
  h: number;
}
interface B {
  w: number;
  h: number;
}

/** 参考实现：一块板能否做出 mask（穷举每一刀的整数位置，含修边）。 */
function refFeasible(boards: B[], parts: P[], mask: number, kerf: number, memo = new Map<string, boolean>()): boolean {
  if (mask === 0) return true;
  if (boards.length === 0) return false;
  const key = JSON.stringify(boards) + '|' + mask;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;

  const board = boards[0];
  const restBoards = boards.slice(1);

  // 枚举分配给当前板的子集 sub。
  for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
    if (!refOneBoard(board, parts, sub, kerf, new Map())) continue;
    if (refFeasible(restBoards, parts, mask ^ sub, kerf, memo)) {
      memo.set(key, true);
      return true;
    }
  }
  // 当前板不参与。
  const result = refFeasible(restBoards, parts, mask, kerf, memo);
  memo.set(key, result);
  return result;
}

function refOneBoard(board: B, parts: P[], mask: number, kerf: number, memo: Map<string, boolean>): boolean {
  if (mask === 0) return true;
  const key = `${board.w}x${board.h}|${mask}`;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;

  // 单件：放得下即可（可修边）。
  if ((mask & (mask - 1)) === 0) {
    const i = 31 - Math.clz32(mask);
    const ok = parts[i].w <= board.w && parts[i].h <= board.h;
    memo.set(key, ok);
    return ok;
  }

  // 纵切：枚举净尺寸 s（0..w），左 s、右 w-kerf-s（>0 才保留）。
  for (let s = 0; s <= board.w; s++) {
    const rw = board.w - kerf - s;
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const other = mask ^ sub;
      if (other === 0) continue;
      const leftOk = s === 0 ? sub === 0 : refOneBoard({ w: s, h: board.h }, parts, sub, kerf, memo);
      if (s === 0) continue;
      if (!leftOk) continue;
      if (rw <= 0) {
        if (other !== 0) continue;
      } else if (!refOneBoard({ w: rw, h: board.h }, parts, other, kerf, memo)) continue;
      memo.set(key, true);
      return true;
    }
  }

  // 横切。
  for (let s = 0; s <= board.h; s++) {
    const th = board.h - kerf - s;
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const other = mask ^ sub;
      if (other === 0) continue;
      const bottomOk = s === 0 ? false : refOneBoard({ w: board.w, h: s }, parts, sub, kerf, memo);
      if (!bottomOk) continue;
      if (th <= 0) {
        if (other !== 0) continue;
      } else if (!refOneBoard({ w: board.w, h: th }, parts, other, kerf, memo)) continue;
      memo.set(key, true);
      return true;
    }
  }

  memo.set(key, false);
  return false;
}

/** 参考刻度：直接按题意枚举 s。 */
function refScales(boards: B[], parts: P[], partIndex: number, mask: number, kerf: number, dir: 'V' | 'H'): number[] {
  const board = boards[0];
  const others = boards.slice(1);
  const bit = 1 << partIndex;
  const rest = mask ^ bit;
  const out: number[] = [];
  const limit = dir === 'V' ? board.w : board.h;
  for (let s = 0; s <= limit; s++) {
    let keptOk: boolean;
    let nextBoards: B[];
    if (dir === 'V') {
      keptOk = s >= parts[partIndex].w && board.h >= parts[partIndex].h;
      const rw = board.w - kerf - s;
      nextBoards = rw > 0 ? [...others, { w: rw, h: board.h }] : [...others];
    } else {
      keptOk = s >= parts[partIndex].h && board.w >= parts[partIndex].w;
      const th = board.h - kerf - s;
      nextBoards = th > 0 ? [...others, { w: board.w, h: th }] : [...others];
    }
    if (keptOk && refFeasible(nextBoards, parts, rest, kerf)) out.push(s);
  }
  return out;
}

// 固定伪随机，保证可复现。
let seed = 1234567;
const rnd = (n: number) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return (seed % n) + 1;
};

let cases = 0;
for (let round = 0; round < 400; round++) {
  const n = rnd(4); // 1..4 件，控制穷举规模
  const kerf = rnd(4) - 1; // 0..3
  const parts: P[] = Array.from({ length: n }, () => ({ w: rnd(8), h: rnd(8) }));
  const bw = rnd(14) + 4;
  const bh = rnd(14) + 4;
  const board: B = { w: bw, h: bh };
  const mask = (1 << n) - 1;
  const packer = new Packer(parts, kerf);

  // 1) feasible 交叉比对。
  const got = packer.feasible(board, mask);
  const want = refOneBoard(board, parts, mask, kerf, new Map());
  if (got !== want) {
    console.error('feasible 不一致', { board, parts, kerf, mask, got, want });
    process.exit(1);
  }

  // 2) 多板（随机加一块小板）可行性比对。
  const boards: B[] = [board, { w: rnd(10), h: rnd(10) }];
  const gotMulti = packer.feasibleAcrossBoards(boards, mask);
  const wantMulti = refFeasible(boards, parts, mask, kerf);
  if (gotMulti !== wantMulti) {
    console.error('多板 feasible 不一致', { boards, parts, kerf, gotMulti, wantMulti });
    process.exit(1);
  }

  // 3) 刻度逐一比对（两个切向、每个板件）。
  for (let pi = 0; pi < n; pi++) {
    for (const dir of ['V', 'H'] as const) {
      const gotScales = computeScales(packer, board, [board], pi, mask, dir);
      const wantScales = refScales([board], parts, pi, mask, kerf, dir);
      if (JSON.stringify(gotScales) !== JSON.stringify(wantScales)) {
        console.error('刻度不一致', { board, parts, kerf, pi, dir, gotScales, wantScales });
        process.exit(1);
      }
      // 区间合并后总能还原。
      const ranges = mergeRanges(gotScales);
      const rebuilt = ranges.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, k) => r.from + k));
      if (JSON.stringify(rebuilt) !== JSON.stringify(gotScales)) {
        console.error('区间合并不可逆', { gotScales, ranges });
        process.exit(1);
      }
    }
  }
  cases++;
}

console.log(`交叉校验通过：${cases} 个随机场景，feasible / 多板 / 全部刻度 / 区间合并均与穷举参考实现一致。`);
