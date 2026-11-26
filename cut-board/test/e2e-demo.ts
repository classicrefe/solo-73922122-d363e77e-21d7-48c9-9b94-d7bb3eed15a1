/**
 * 端到端场景演示（不依赖浏览器）：
 * 1200×600 余板、锯缝 3mm，3 件板件，模拟「查刻度 → 登记实切（含一次锯偏）→ 领板 → 完工」。
 * 运行：npx tsx test/e2e-demo.ts
 */
import {
  adviseScales,
  applyCut,
  claimCandidates,
  claimPart,
  createInitialState,
  isStillFeasible,
  remainingParts,
} from '../src/core/state.js';

let state = createInitialState(3, 1200, 600, [
  { name: 'A', w: 400, h: 300 },
  { name: 'B', w: 300, h: 300 },
  { name: 'C', w: 250, h: 200 },
]);

const show = (title: string) => {
  console.log(`\n== ${title} ==`);
  console.log('余板:', state.boards.map((b) => `#${b.id} ${b.w}×${b.h}`).join('，') || '无');
  console.log('板件:', state.parts.map((p) => `${p.name}${p.claimed ? '(已领)' : ''}`).join('，'));
  console.log('整体仍可行:', isStillFeasible(state));
};

show('初始状态');
const board0 = state.boards[0].id;

// 1) 选 A 件纵切，查刻度。
let advice = adviseScales(state, board0, 0, 'V');
console.log('\n[A 纵切] 可行区间:', advice.ranges.map((r) => `${r.from}-${r.to}`).join('，'));

// 2) 锯偏演示：在可行区间外下锯（s=395 < 下限 400），系统按实切更新。
console.log('\n登记锯偏实切 s=395（推荐区间 400-897 之外）');
const drifted = applyCut(state, { boardId: board0, direction: 'V', s: 395 }).state;
console.log('锯偏后余板:', drifted.boards.map((b) => `#${b.id} ${b.w}×${b.h}`).join('，'));
const deadAdvice = adviseScales(drifted, drifted.boards[0].id, 0, 'V');
console.log('在 395 宽余板上重算 A 纵切:', deadAdvice.ranges.length ? '有解' : '没有可行刻度（该板已无法做出 A，符合预期）');
console.log('整体任务仍可行（A 可改从 802 宽余板做出）:', isStillFeasible(drifted));

// 3) 回到正轨：用 802 宽的右板做 A。纵切修宽 400，再横切修高 300。
state = drifted;
const rightBoard = state.boards.find((b) => b.w === 802)!.id;
advice = adviseScales(state, rightBoard, 0, 'V');
console.log('\n[802 板上 A 纵切] 可行区间:', advice.ranges.map((r) => `${r.from}-${r.to}`).join('，'));
state = applyCut(state, { boardId: rightBoard, direction: 'V', s: 400 }).state;
show('802 板修宽后');
const aStrip = state.boards.find((b) => b.w === 400 && b.h === 600)!.id;
state = applyCut(state, { boardId: aStrip, direction: 'H', s: 300 }).state;
show('修高后');

// 4) 领走 A。
const candA = claimCandidates(state).find((c) => c.part.name === 'A')!;
state = claimPart(state, candA.board.id, candA.part.id);
show('领走 A');

// 5) 剩余 B、C 自动加工直到领齐。
let guard = 0;
while (!state.completed && guard++ < 20) {
  const remaining = remainingParts(state);
  const first = remaining[0];
  const target = state.boards.find((b) => b.w >= first.part.w && b.h >= first.part.h);
  if (!target) {
    console.log('找不到可加工余板，停止。');
    break;
  }
  const advV = adviseScales(state, target.id, first.index, 'V');
  if (advV.scales.length === 0) {
    console.log(`${first.part.name} 无可行纵切刻度，停止。`);
    break;
  }
  state = applyCut(state, { boardId: target.id, direction: 'V', s: first.part.w }).state;
  const strip = state.boards.find((b) => b.w === first.part.w && b.h >= first.part.h);
  if (strip) state = applyCut(state, { boardId: strip.id, direction: 'H', s: first.part.h }).state;
  const cand = claimCandidates(state).find((c) => c.part.id === first.part.id);
  if (cand) state = claimPart(state, cand.board.id, cand.part.id);
  show(`领走 ${first.part.name}`);
}

console.log('\n完工状态:', state.completed ? '是 ✔' : '否');
if (!state.completed) process.exit(1);
