import { describe, expect, it } from '../shims/vitest.js';
import { Packer, mergeRanges } from '../../src/core/packer';
import {
  adviseScales,
  applyCut,
  buildPacker,
  claimCandidates,
  claimPart,
  createInitialState,
  isStillFeasible,
  remainingMask,
  validateInputs,
} from '../../src/core/state';

const parts = (arr: [number, number][]) => arr.map(([w, h], i) => ({ id: i, name: `${i + 1}#`, w, h, claimed: false }));

describe('Packer 基础排料', () => {
  it('单件放得下即可，含修边', () => {
    const p = new Packer([{ w: 300, h: 200 }], 3);
    expect(p.feasible({ w: 300, h: 200 }, 1)).toBe(true);
    expect(p.feasible({ w: 1000, h: 1200 }, 1)).toBe(true);
    expect(p.feasible({ w: 299, h: 200 }, 1)).toBe(false);
    expect(p.feasible({ w: 300, h: 199 }, 1)).toBe(false);
  });

  it('方向固定，旋转后匹配不算可行', () => {
    const p = new Packer([{ w: 300, h: 200 }], 0);
    expect(p.feasible({ w: 200, h: 300 }, 1)).toBe(false);
  });

  it('两件横排，考虑锯缝', () => {
    const p = new Packer(
      [
        { w: 200, h: 100 },
        { w: 300, h: 100 },
      ],
      3,
    );
    expect(p.feasible({ w: 503, h: 100 }, 0b11)).toBe(true);
    expect(p.feasible({ w: 502, h: 100 }, 0b11)).toBe(false);
    // 上下叠放也可以（高度足够时）。
    expect(p.feasible({ w: 300, h: 203 }, 0b11)).toBe(true);
    expect(p.feasible({ w: 300, h: 202 }, 0b11)).toBe(false);
  });

  it('L 形布局需要先纵切再横切', () => {
    // 300x400 板，300x200 与 200x200：左 200 宽叠两件 200 高，右 100 废；
    // 或上 300x200，下条 300x200 再纵切。
    const p = new Packer(
      [
        { w: 300, h: 200 },
        { w: 200, h: 200 },
      ],
      0,
    );
    expect(p.feasible({ w: 300, h: 400 }, 0b11)).toBe(true);
    expect(p.feasible({ w: 299, h: 400 }, 0b11)).toBe(false);
    expect(p.feasible({ w: 300, h: 399 }, 0b11)).toBe(false);
  });

  it('minW / minH 与直接判定一致', () => {
    const p = new Packer(
      [
        { w: 200, h: 100 },
        { w: 300, h: 100 },
      ],
      3,
    );
    expect(p.minW(0b11, 100)).toBe(503);
    expect(p.minH(0b11, 300)).toBe(203);
    expect(p.minW(0b11, 99)).toBe(0xffff);
  });

  it('不可行任务（面积或尺寸超界）', () => {
    const p = new Packer(
      [
        { w: 600, h: 600 },
        { w: 601, h: 1 },
      ],
      0,
    );
    expect(p.feasible({ w: 1200, h: 600 }, 0b11)).toBe(false);
    expect(isStillFeasible({
      kerf: 0,
      originalW: 1200,
      originalH: 600,
      boards: [{ id: 1, w: 1200, h: 600, x: 0, y: 0, disabled: false }],
      parts: parts([
        [600, 600],
        [601, 1],
      ]),
      defects: [],
      claims: [],
      log: [],
      completed: false,
    })).toBe(false);
  });
});

describe('computeScales 刻度计算', () => {
  it('单件纵切：刻度从板件宽到板宽（含修边越过板边）', () => {
    const state = createInitialState(3, 1000, 500, [{ name: '1#', w: 300, h: 200 }]);
    const advice = adviseScales(state, state.boards[0].id, 0, 'V');
    expect(advice.scales).toEqual(Array.from({ length: 1000 - 300 + 1 }, (_, i) => i + 300));
    expect(advice.ranges).toEqual([{ from: 300, to: 1000 }]);
  });

  it('单件横切：刻度从板件高到板高', () => {
    const state = createInitialState(0, 1000, 500, [{ name: '1#', w: 300, h: 200 }]);
    const advice = adviseScales(state, state.boards[0].id, 0, 'H');
    expect(advice.ranges).toEqual([{ from: 200, to: 500 }]);
  });

  it('两件同高横排：纵切刻度必须保证右侧还能放下第二件', () => {
    // 板 1000x100，缝 3；件1 200x100、件2 300x100。
    // 左条 ≥200；右宽 = 1000-3-s ≥ 300 → s ≤ 697。
    const state = createInitialState(3, 1000, 100, [
      { name: '1#', w: 200, h: 100 },
      { name: '2#', w: 300, h: 100 },
    ]);
    const advice = adviseScales(state, state.boards[0].id, 0, 'V');
    expect(advice.ranges).toEqual([{ from: 200, to: 697 }]);
  });

  it('锯缝越大可行刻度区间越窄', () => {
    const mk = (kerf: number) => {
      const s = createInitialState(kerf, 1000, 100, [
        { name: '1#', w: 200, h: 100 },
        { name: '2#', w: 300, h: 100 },
      ]);
      return adviseScales(s, s.boards[0].id, 0, 'V').ranges;
    };
    expect(mk(3)).toEqual([{ from: 200, to: 697 }]);
    expect(mk(10)).toEqual([{ from: 200, to: 690 }]);
    // 缝 501：两件宽 200+300 + 501 = 1001 > 1000，无解。
    expect(mk(501)).toEqual([]);
  });

  it('没有可行刻度时返回空并明示', () => {
    const state = createInitialState(0, 400, 400, [
      { name: '1#', w: 500, h: 100 },
    ]);
    const advice = adviseScales(state, state.boards[0].id, 0, 'V');
    expect(advice.scales).toEqual([]);
    expect(advice.ranges).toEqual([]);
    expect(isStillFeasible(state)).toBe(false);
  });

  it('mergeRanges 分开显示不相连区间', () => {
    expect(mergeRanges([1, 2, 3, 5, 6, 9])).toEqual([
      { from: 1, to: 3 },
      { from: 5, to: 6 },
      { from: 9, to: 9 },
    ]);
    expect(mergeRanges([])).toEqual([]);
  });
});

describe('实切登记与领板全流程', () => {
  it('按实切更新余板，锯缝吃掉的宽度不保留', () => {
    const state = createInitialState(3, 1000, 500, [{ name: '1#', w: 300, h: 200 }]);
    const result = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 300 });
    const sizes = result.state.boards.map((b) => `${b.w}x${b.h}`).sort();
    expect(sizes).toEqual(['300x500', '697x500']);
  });

  it('锯缝越过板边（修边）时只保留一侧', () => {
    const state = createInitialState(3, 1000, 500, [{ name: '1#', w: 300, h: 200 }]);
    // s = 999，右侧 = 1000-3-999 = -2，无右板。
    const result = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 999 });
    expect(result.state.boards).toHaveLength(1);
    expect(result.state.boards[0]).toMatchObject({ w: 999, h: 500 });
    expect(result.rest).toBeNull();

    // s = 0：左板为空，只剩右侧。
    const r2 = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 0 });
    expect(r2.state.boards).toHaveLength(1);
    expect(r2.state.boards[0]).toMatchObject({ w: 997, h: 500 });
  });

  it('锯缝吃掉整板时余板清空，且无可行刻度', () => {
    // 板宽 3、缝 3、s=0：右宽 = 3-3-0 = 0，两侧都不留料。
    const state = createInitialState(3, 3, 10, [{ name: '1#', w: 2, h: 5 }]);
    const result = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 0 });
    expect(result.state.boards).toHaveLength(0);
    expect(result.kept).toBeNull();
    expect(result.rest).toBeNull();
    expect(isStillFeasible(result.state)).toBe(false);
    expect(adviseScales(result.state, -1, 0, 'V').ranges).toEqual([]);
  });

  it('非法实切净尺寸被拒绝', () => {
    const state = createInitialState(0, 100, 50, [{ name: '1#', w: 10, h: 10 }]);
    expect(() => applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 101 })).toThrow(/整数/);
    expect(() => applyCut(state, { boardId: state.boards[0].id, direction: 'H', s: -1 })).toThrow(/整数/);
  });

  it('锯偏也按实切更新，且重算后可能失去可行性', () => {
    const state = createInitialState(3, 503, 100, [
      { name: '1#', w: 200, h: 100 },
      { name: '2#', w: 300, h: 100 },
    ]);
    // 推荐刻度上限 = 503-3-300 = 200。实切 210（锯偏）。
    const cut = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 210 });
    expect(cut.state.boards.map((b) => b.w)).toEqual([210, 290]);
    expect(isStillFeasible(cut.state)).toBe(false);
  });

  it('全流程：裁切→领板→再裁→领齐→完工', () => {
    let state = createInitialState(3, 1000, 200, [
      { name: '1#', w: 300, h: 200 },
      { name: '2#', w: 400, h: 200 },
    ]);
    expect(isStillFeasible(state)).toBe(true);
    expect(remainingMask(state)).toBe(0b11);

    // 纵切 s=300：300x200（领 1#）与 697x200。
    const cut1 = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 300 });
    state = cut1.state;
    const cands1 = claimCandidates(state);
    expect(cands1).toHaveLength(1);
    expect(cands1[0].part.name).toBe('1#');
    state = claimPart(state, cands1[0].board.id, cands1[0].part.id);
    expect(state.parts[0].claimed).toBe(true);
    expect(state.boards).toHaveLength(1);
    expect(state.boards[0]).toMatchObject({ w: 697, h: 200 });

    // 从 697x200 横/纵修出 400x200：纵切 s=400，右 294 废条。
    const advice = adviseScales(state, state.boards[0].id, 1, 'V');
    expect(advice.ranges).toEqual([{ from: 400, to: 697 }]);
    const cut2 = applyCut(state, { boardId: state.boards[0].id, direction: 'V', s: 400 });
    state = cut2.state;
    const cands2 = claimCandidates(state);
    expect(cands2.some((c) => c.part.name === '2#')).toBe(true);
    state = claimPart(state, cands2.find((c) => c.part.name === '2#')!.board.id, 1);
    expect(state.completed).toBe(true);
    expect(remainingMask(state)).toBe(0);
    // 完工后无刻度可算。
    const adviceDone = adviseScales(state, state.boards[0]?.id ?? -1, 0, 'V');
    expect(adviceDone.ranges).toEqual([]);
  });

  it('尺寸不符不能领板（方向固定不可旋转）', () => {
    const state = createInitialState(0, 300, 200, [{ name: '1#', w: 200, h: 300 }]);
    expect(claimCandidates(state)).toEqual([]);
    expect(() => claimPart(state, state.boards[0].id, 0)).toThrow(/尺寸不符/);
  });

  it('多板排料：横切后两块余板分别承担不同板件', () => {
    // 600x600，缝 0；件 A 600x200、件 B 400x400。
    // 横切 s=200 → 600x200（A）+ 600x400，再在 600x400 上修出 B。
    const state = createInitialState(0, 600, 600, [
      { name: 'A', w: 600, h: 200 },
      { name: 'B', w: 400, h: 400 },
    ]);
    const adviceH = adviseScales(state, state.boards[0].id, 0, 'H');
    // s 必须 ≥200（容 A），且 600x(600-s) 还能做 B（高 ≥400 → s ≤ 200），故只有 200。
    expect(adviceH.ranges).toEqual([{ from: 200, to: 200 }]);
    const cut = applyCut(state, { boardId: state.boards[0].id, direction: 'H', s: 200 });
    expect(isStillFeasible(cut.state)).toBe(true);
    const packer = buildPacker(cut.state);
    expect(
      packer.feasibleAcrossBoards(
        cut.state.boards.map((b) => ({ w: b.w, h: b.h })),
        remainingMask(cut.state),
      ),
    ).toBe(true);
  });
});

describe('输入校验', () => {
  it('拒绝非整数、越界与超量板件', () => {
    expect(validateInputs(3, 1000, 500, [[300, 200]].map(([w, h]) => ({ w, h })))).toEqual([]);
    expect(validateInputs(-1, 1000, 500, [{ w: 1, h: 1 }]).length).toBeGreaterThan(0);
    expect(validateInputs(0, 1201, 500, [{ w: 1, h: 1 }]).length).toBeGreaterThan(0);
    expect(validateInputs(0, 10, 10, [{ w: 1.5, h: 1 }]).length).toBeGreaterThan(0);
    const seven = Array.from({ length: 7 }, () => ({ w: 10, h: 10 }));
    expect(validateInputs(0, 100, 100, seven).some((e) => e.field === 'parts')).toBe(true);
  });
});

describe('6 件板性能与正确性', () => {
  it('1200 板上 6 件混合板件，刻度计算在限时内完成且可行', () => {
    const dims: [number, number][] = [
      [300, 200],
      [250, 180],
      [400, 300],
      [200, 200],
      [350, 150],
      [180, 120],
    ];
    const state = createInitialState(3, 1200, 1200, dims.map(([w, h]) => ({ name: `${w}x${h}`, w, h })));
    const t0 = Date.now();
    const feasible = isStillFeasible(state);
    const advice = adviseScales(state, state.boards[0].id, 0, 'V');
    const elapsed = Date.now() - t0;
    expect(feasible).toBe(true);
    expect(advice.scales.length).toBeGreaterThan(0);
    // 宽松上限，CI 上也应远低于此。
    expect(elapsed).toBeLessThan(3000);
  });
});
