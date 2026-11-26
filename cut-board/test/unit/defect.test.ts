import { describe, expect, it } from '../shims/vitest.js';
import {
  adviseScales,
  applyCut,
  claimCandidates,
  claimPart,
  createInitialState,
  disabledBoards,
  isStillFeasible,
  overlapArea,
  registerDefect,
  returnedClaims,
} from '../../src/core/state';

/** 1200×600 原板、锯缝 0、两件 400×300 与 300×300。 */
function base() {
  return createInitialState(0, 1200, 600, [
    { name: 'A', w: 400, h: 300 },
    { name: 'B', w: 300, h: 300 },
  ]);
}

describe('瑕疵矩形校验', () => {
  it('拒绝非整数坐标', () => {
    const s = base();
    expect(() => registerDefect(s, { x1: 0, y1: 0, x2: 10.5, y2: 10 })).toThrow(/整数/);
  });

  it('拒绝超出原板范围', () => {
    const s = base();
    expect(() => registerDefect(s, { x1: -1, y1: 0, x2: 10, y2: 10 })).toThrow(/原板/);
    expect(() => registerDefect(s, { x1: 0, y1: 0, x2: 1201, y2: 10 })).toThrow(/原板/);
    expect(() => registerDefect(s, { x1: 0, y1: 0, x2: 10, y2: 601 })).toThrow(/原板/);
  });

  it('拒绝无面积矩形', () => {
    const s = base();
    expect(() => registerDefect(s, { x1: 10, y1: 10, x2: 10, y2: 20 })).toThrow(/面积/);
    expect(() => registerDefect(s, { x1: 10, y1: 10, x2: 20, y2: 10 })).toThrow(/面积/);
    expect(() => registerDefect(s, { x1: 20, y1: 20, x2: 10, y2: 30 })).toThrow(/面积/);
  });

  it('贴边的完整矩形可受理', () => {
    const s = base();
    const r = registerDefect(s, { x1: 0, y1: 0, x2: 1200, y2: 600 });
    expect(r.state.defects).toHaveLength(1);
    expect(r.disabledBoardIds).toHaveLength(1);
  });
});

describe('重叠判定', () => {
  it('只有重叠面积大于零才算受损', () => {
    const board = { x: 100, y: 100, w: 200, h: 200 };
    // 仅共边 / 共点：重叠面积为 0，不算受损。
    expect(overlapArea({ x1: 0, y1: 0, x2: 100, y2: 50 }, board)).toBe(0);
    expect(overlapArea({ x1: 300, y1: 100, x2: 400, y2: 200 }, board)).toBe(0);
    // 进入 1mm 即受损。
    expect(overlapArea({ x1: 0, y1: 100, x2: 101, y2: 150 }, board)).toBe(50);
    expect(overlapArea({ x1: 150, y1: 150, x2: 200, y2: 200 }, board)).toBe(50 * 50);
  });

  it('瑕疵只与已切掉的位置重叠时不伤及当前余板', () => {
    const s0 = base();
    // 横切 s=300：下 1200×300 余板，上 1200×300 余板。
    const s1 = applyCut(s0, { boardId: s0.boards[0].id, direction: 'H', s: 300 }).state;
    // 停用下侧板，保留上侧板（y=300）。
    const lower = s1.boards.find((b) => b.y === 0)!;
    const s2 = registerDefect(s1, { x1: 0, y1: 0, x2: 100, y2: 100 }).state;
    expect(s2.boards.find((b) => b.id === lower.id)!.disabled).toBe(true);
    const upper = s2.boards.find((b) => b.y === 300)!;
    expect(upper.disabled).toBe(false);
    // 再登记一处只在上侧范围之外的瑕疵，上侧板仍不受损。
    const s3 = registerDefect(s2, { x1: 0, y1: 0, x2: 100, y2: 299 }).state;
    expect(s3.boards.find((b) => b.id === upper.id)!.disabled).toBe(false);
  });
});

describe('受损余板退出实切 / 领板 / 刻度', () => {
  it('停用余板后不再出现于可选余板与领板候选，且单独不可实切', () => {
    const s0 = base();
    const s1 = registerDefect(s0, { x1: 0, y1: 0, x2: 100, y2: 100 }).state;
    expect(disabledBoards(s1)).toHaveLength(1);
    expect(claimCandidates(s1)).toHaveLength(0);
    expect(isStillFeasible(s1)).toBe(false);
    expect(() => applyCut(s1, { boardId: s0.boards[0].id, direction: 'V', s: 400 })).toThrow(/停用/);
    expect(() => claimPart(s1, s0.boards[0].id, 0)).toThrow(/停用/);
  });

  it('停用板影响可行刻度：另一块余板的刻度不再把停用板算进去', () => {
    // 两块余板各 400×300，只够做 A、B 各一件。
    const s0 = base();
    const cut = applyCut(s0, { boardId: s0.boards[0].id, direction: 'V', s: 400 }).state;
    // 400×300（x=0）与 800×300（x=400）。
    const left = cut.boards.find((b) => b.x === 0 && b.w === 400)!;
    const right = cut.boards.find((b) => b.x === 400)!;
    // 瑕疵盖住左板，左板停用。
    const s1 = registerDefect(cut, { x1: 0, y1: 0, x2: 50, y2: 50 }).state;
    expect(s1.boards.find((b) => b.id === left.id)!.disabled).toBe(true);
    expect(s1.boards.find((b) => b.id === right.id)!.disabled).toBe(false);
    // 右板单独还能同时做 A、B，故仍有可行刻度。
    expect(isStillFeasible(s1)).toBe(true);
    const adv = adviseScales(s1, right.id, 0, 'V');
    expect(adv.scales.length).toBeGreaterThan(0);
    // 若再停用右板，则无任何可行刻度。
    const s2 = registerDefect(s1, { x1: 400, y1: 0, x2: 450, y2: 50 }).state;
    expect(isStillFeasible(s2)).toBe(false);
    expect(adviseScales(s2, right.id, 0, 'V').scales).toEqual([]);
  });
});

describe('已领板退回与补领', () => {
  it('受损已领板按原余板号与板件号列入退回清单，板件恢复待领', () => {
    const s0 = base();
    // 纵切 400：左板 400×600 修高 300 领 A。
    let s = applyCut(s0, { boardId: s0.boards[0].id, direction: 'V', s: 400 }).state;
    const left = s.boards.find((b) => b.w === 400)!;
    s = applyCut(s, { boardId: left.id, direction: 'H', s: 300 }).state;
    const cand = claimCandidates(s).find((c) => c.part.name === 'A')!;
    s = claimPart(s, cand.board.id, cand.part.id);
    expect(s.parts[0].claimed).toBe(true);
    expect(s.claims).toHaveLength(1);

    // 瑕疵落在 A 所在位置（左下角），A 退回。
    const r = registerDefect(s, { x1: 10, y1: 10, x2: 30, y2: 30 });
    expect(r.returnedClaims).toHaveLength(1);
    expect(r.returnedClaims[0].partName).toBe('A');
    expect(r.returnedClaims[0].boardId).toBe(cand.board.id);
    expect(r.state.parts[0].claimed).toBe(false);
    expect(returnedClaims(r.state)).toHaveLength(1);
    // 完工重新打开。
    expect(r.state.completed).toBe(false);
  });

  it('同一块坏料只处置一次，重复登记只新增瑕疵不重复退回', () => {
    const s0 = base();
    let s = applyCut(s0, { boardId: s0.boards[0].id, direction: 'V', s: 400 }).state;
    const left = s.boards.find((b) => b.w === 400)!;
    s = applyCut(s, { boardId: left.id, direction: 'H', s: 300 }).state;
    s = claimPart(s, claimCandidates(s)[0].board.id, claimCandidates(s)[0].part.id);

    const r1 = registerDefect(s, { x1: 0, y1: 0, x2: 50, y2: 50 });
    expect(r1.returnedClaims).toHaveLength(1);
    const r2 = registerDefect(r1.state, { x1: 0, y1: 0, x2: 60, y2: 60 });
    expect(r2.returnedClaims).toHaveLength(0);
    expect(returnedClaims(r2.state)).toHaveLength(1);
    expect(r2.state.claims[0].returnedBy).toBeDefined();
  });

  it('补领后按新余板在原板上的位置核对，可再次被新瑕疵退回', () => {
    let s = createInitialState(0, 700, 300, [
      { name: 'A', w: 300, h: 300 },
      { name: 'B', w: 300, h: 300 },
    ]);
    // 纵切 300：左 300×300（x=0）给 A，右 400×300（x=300）。
    s = applyCut(s, { boardId: s.boards[0].id, direction: 'V', s: 300 }).state;
    const firstA = claimCandidates(s).find((c) => c.part.name === 'A')!;
    s = claimPart(s, firstA.board.id, firstA.part.id);
    expect(s.parts[0].claimed).toBe(true);

    // 瑕疵落在原 A 位置 → 退回。
    const r1 = registerDefect(s, { x1: 0, y1: 0, x2: 10, y2: 10 });
    expect(r1.returnedClaims).toHaveLength(1);
    s = r1.state;

    // 从右侧 400×300 板（x=300）补领 A。
    const right = s.boards.find((b) => b.x === 300)!;
    s = applyCut(s, { boardId: right.id, direction: 'V', s: 300 }).state;
    const secondA = claimCandidates(s).find((c) => c.part.name === 'A')!;
    expect(secondA.board.x).toBe(300);
    s = claimPart(s, secondA.board.id, secondA.part.id);
    expect(s.parts[0].claimed).toBe(true);

    // 新瑕疵落在旧位置：不应影响补领的 A（已在 x=300）。
    const r2 = registerDefect(s, { x1: 0, y1: 0, x2: 20, y2: 20 });
    expect(r2.returnedClaims).toHaveLength(0);
    expect(r2.state.parts[0].claimed).toBe(true);

    // 新瑕疵落在补领位置：再次退回。
    const r3 = registerDefect(r2.state, { x1: 300, y1: 0, x2: 320, y2: 20 });
    expect(r3.returnedClaims).toHaveLength(1);
    expect(r3.returnedClaims[0].boardId).toBe(secondA.board.id);
    expect(r3.state.parts[0].claimed).toBe(false);
  });

  it('完工后补记瑕疵可重新打开工作台', () => {
    let s = createInitialState(0, 700, 300, [
      { name: 'A', w: 300, h: 300 },
      { name: 'B', w: 300, h: 300 },
    ]);
    // 纵切 300：左 300×300（x=0）领 A；右 400×300（x=300）再纵切 300 领 B。
    s = applyCut(s, { boardId: s.boards[0].id, direction: 'V', s: 300 }).state;
    s = claimPart(s, claimCandidates(s).find((c) => c.part.name === 'A')!.board.id, 0);
    const right = s.boards.find((b) => b.x === 300)!;
    s = applyCut(s, { boardId: right.id, direction: 'V', s: 300 }).state;
    s = claimPart(s, claimCandidates(s).find((c) => c.part.name === 'B')!.board.id, 1);
    expect(s.completed).toBe(true);

    // 完工后发现瑕疵盖住 B 的位置（x=300 起）。
    const r = registerDefect(s, { x1: 310, y1: 10, x2: 330, y2: 30 });
    expect(r.state.completed).toBe(false);
    expect(r.returnedClaims.some((c) => c.partName === 'B')).toBe(true);
    expect(r.state.parts.find((p) => p.name === 'B')!.claimed).toBe(false);
  });
});
