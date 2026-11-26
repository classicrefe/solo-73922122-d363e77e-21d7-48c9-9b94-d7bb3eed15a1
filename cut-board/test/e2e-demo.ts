/**
 * 端到端场景演示（不依赖浏览器）：
 * 1200×600 余板、锯缝 3mm，2 件板件，模拟「查刻度 → 实切 → 领板 →
 * 登记瑕疵退回已领板件 → 补领 → 完工后补记瑕疵 → 重新打开工作台」。
 * 运行：npx tsx test/e2e-demo.ts
 */
import {
  adviseScales,
  applyCut,
  claimCandidates,
  claimPart,
  createInitialState,
  disabledBoards,
  registerDefect,
  remainingParts,
  returnedClaims,
} from '../src/core/state.js';

let state = createInitialState(3, 1200, 600, [
  { name: 'A', w: 400, h: 300 },
  { name: 'B', w: 300, h: 300 },
]);

const show = (title: string) => {
  console.log(`\n== ${title} ==`);
  console.log(
    '可用余板:',
    state.boards
      .filter((b) => !b.disabled)
      .map((b) => `#${b.id} ${b.w}×${b.h}@(${b.x},${b.y})`)
      .join('，') || '无',
  );
  if (disabledBoards(state).length > 0) {
    console.log('停用余板:', disabledBoards(state).map((b) => `#${b.id}`).join('，'));
  }
  console.log('板件:', state.parts.map((p) => `${p.name}${p.claimed ? '(已领)' : '(待领)'}`).join('，'));
  console.log('完工:', state.completed);
};

show('初始状态');
const board0 = state.boards[0].id;

// 1) 查 A 的纵切刻度，并按 s=400 下锯；x=0 留 400×600，x=403 留 797×600。
const advice = adviseScales(state, board0, 0, 'V');
console.log('\n[A 纵切] 可行区间:', advice.ranges.map((r) => `${r.from}-${r.to}`).join('，'));
state = applyCut(state, { boardId: board0, direction: 'V', s: 400 }).state;
show('纵切 400 后');

// 2) 把 400×600 横切修高 300，领走 A。
let left = state.boards.find((b) => b.w === 400 && b.h === 600)!;
state = applyCut(state, { boardId: left.id, direction: 'H', s: 300 }).state;
const candA = claimCandidates(state).find((c) => c.part.name === 'A')!;
state = claimPart(state, candA.board.id, candA.part.id);
const claimA1 = state.claims.find((c) => c.partName === 'A')!;
console.log(`\n领走 A：原余板 #${claimA1.boardId}，位置 (${claimA1.x},${claimA1.y}) ${claimA1.w}×${claimA1.h}`);
show('领走 A');

// 3) 发现原板瑕疵 (10,10)-(20,20)，正好盖住已领 A → 退回、A 恢复待领。
const r1 = registerDefect(state, { x1: 10, y1: 10, x2: 20, y2: 20 });
state = r1.state;
console.log(
  `\n登记瑕疵 → 退回 ${r1.returnedClaims.map((c) => `原余板#${c.boardId} ${c.partName}`).join('、')}；A 恢复待领。`,
);
show('瑕疵退回后');

// 4) 同一位置重复登记：不重复退回。
const r2 = registerDefect(state, { x1: 10, y1: 10, x2: 25, y2: 25 });
console.log('\n重复登记同一位置瑕疵 → 本次新退回件数:', r2.returnedClaims.length);
state = r2.state;

// 5) 补领：从右侧 797×600（x=403）纵切 400 再横切 300，重新做出 A。
state = applyCut(state, { boardId: state.boards.find((b) => b.w === 797)!.id, direction: 'V', s: 400 }).state;
left = state.boards.find((b) => b.w === 400 && b.h === 600)!;
state = applyCut(state, { boardId: left.id, direction: 'H', s: 300 }).state;
const candA2 = claimCandidates(state).find((c) => c.part.name === 'A')!;
state = claimPart(state, candA2.board.id, candA2.part.id);
const claimA2 = state.claims.filter((c) => c.partName === 'A' && !c.returned).at(-1)!;
console.log(`\n补领 A：新位置 (${claimA2.x},${claimA2.y})，与旧位置不同，按自身位置核对。`);
show('补领 A');

// 6) 继续做 B 并领走。
const b = remainingParts(state)[0];
const targetB = state.boards.find((x) => x.w >= b.part.w && x.h >= b.part.h)!;
state = applyCut(state, { boardId: targetB.id, direction: 'V', s: b.part.w }).state;
const strip = state.boards.find((x) => x.w === b.part.w && x.h >= b.part.h)!;
state = applyCut(state, { boardId: strip.id, direction: 'H', s: b.part.h }).state;
const candB = claimCandidates(state).find((c) => c.part.name === 'B')!;
state = claimPart(state, candB.board.id, candB.part.id);
show('领走 B');

// 7) 完工后补记瑕疵：盖住 B 的补领位置 → 重新打开工作台。
const claimB = state.claims.find((c) => c.partName === 'B')!;
const r3 = registerDefect(state, {
  x1: claimB.x + 5,
  y1: claimB.y + 5,
  x2: claimB.x + 15,
  y2: claimB.y + 15,
});
state = r3.state;
console.log(`\n完工后补记瑕疵 → 完工重新打开: ${!state.completed}；B 待领: ${!state.parts.find((p) => p.name === 'B')!.claimed}`);
show('完工后补记瑕疵');

console.log('\n退回清单:', returnedClaims(state).map((c) => `原余板#${c.boardId} ${c.partName}`).join('，') || '无');
console.log('已登记瑕疵:', state.defects.map((d) => `#${d.id} (${d.x1},${d.y1})-(${d.x2},${d.y2})`).join('，'));

if (!returnedClaims(state).some((c) => c.partName === 'B')) process.exit(1);
if (state.completed) process.exit(1);
