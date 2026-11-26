import type { AppState, Board, ClaimRecord, CutInput, CutResult, Part } from './types';
import { Packer, computeScales, mergeRanges, type ScaleRange, type SolverPart } from './packer';

export type {
  AppState,
  Board,
  ClaimRecord,
  CutDirection,
  CutInput,
  CutResult,
  Defect,
  Part,
} from './types';

export const MAX_PARTS = 6;
export const MAX_EDGE = 1200;

let boardSeq = 1;
let logSeq = 1;
let defectSeq = 1;
let claimSeq = 1;

function nextBoardId(): number {
  return boardSeq++;
}

export function createInitialState(kerf: number, boardW: number, boardH: number, parts: Omit<Part, 'id' | 'claimed'>[]): AppState {
  boardSeq = 1;
  logSeq = 1;
  defectSeq = 1;
  claimSeq = 1;
  return {
    kerf,
    originalW: boardW,
    originalH: boardH,
    boards: [{ id: nextBoardId(), w: boardW, h: boardH, x: 0, y: 0, disabled: false }],
    parts: parts.map((p, i) => ({ ...p, id: i, claimed: false })),
    defects: [],
    claims: [],
    log: [{ id: logSeq++, text: `录入余板 ${boardW}×${boardH} mm，锯缝 ${kerf} mm，待领板件 ${parts.length} 件。` }],
    completed: false,
  };
}

function pushLog(state: AppState, text: string): void {
  state.log = [{ id: logSeq++, text }, ...state.log];
}

function recomputeCompleted(state: AppState): void {
  state.completed = state.parts.every((p) => p.claimed);
}

/** 未被瑕疵停用的余板；参与实切、领板与刻度计算。 */
export function activeBoards(state: AppState): Board[] {
  return state.boards.filter((b) => !b.disabled);
}

/** 因瑕疵停用的余板；退出实切、领板与刻度计算。 */
export function disabledBoards(state: AppState): Board[] {
  return state.boards.filter((b) => b.disabled);
}

/** 被瑕疵退回的坏料（退回清单）。 */
export function returnedClaims(state: AppState): ClaimRecord[] {
  return state.claims.filter((c) => c.returned);
}

/** 矩形与余板（以原板坐标记录）的重叠面积；仅正面积才算受损。 */
export function overlapArea(rect: { x1: number; y1: number; x2: number; y2: number }, board: Pick<Board, 'x' | 'y' | 'w' | 'h'>): number {
  const ix = Math.min(rect.x2, board.x + board.w) - Math.max(rect.x1, board.x);
  const iy = Math.min(rect.y2, board.y + board.h) - Math.max(rect.y1, board.y);
  return ix > 0 && iy > 0 ? ix * iy : 0;
}

/** 登记一次贯穿实切。即使锯偏（s 不在推荐刻度内）也按实测净尺寸更新余板。 */
export function applyCut(state: AppState, input: CutInput): CutResult {
  const board = state.boards.find((b) => b.id === input.boardId);
  if (!board) throw new Error('余板不存在');
  if (board.disabled) throw new Error('该余板已因瑕疵停用，不能参与实切');
  const { s, direction } = input;
  const limit = direction === 'V' ? board.w : board.h;
  if (!Number.isInteger(s) || s < 0 || s > limit) {
    throw new Error(`净尺寸必须是 0..${limit} 之间的整数`);
  }

  const next: AppState = structuredClone(state);
  const target = next.boards.find((b) => b.id === input.boardId)!;
  const far = limit - next.kerf - s;

  let kept: Board | null = null;
  let rest: Board | null = null;

  if (direction === 'V') {
    if (s > 0) kept = { id: nextBoardId(), w: s, h: target.h, x: target.x, y: target.y, disabled: false };
    if (far > 0) {
      rest = { id: nextBoardId(), w: far, h: target.h, x: target.x + s + next.kerf, y: target.y, disabled: false };
    }
  } else {
    if (s > 0) kept = { id: nextBoardId(), w: target.w, h: s, x: target.x, y: target.y, disabled: false };
    if (far > 0) {
      rest = { id: nextBoardId(), w: target.w, h: far, x: target.x, y: target.y + s + next.kerf, disabled: false };
    }
  }

  next.boards = next.boards.filter((b) => b.id !== target.id);
  if (kept) next.boards.push(kept);
  if (rest) next.boards.push(rest);

  const dirText = direction === 'V' ? '纵切' : '横切';
  const pieces = [kept, rest].filter(Boolean).map((b) => `${b!.w}×${b!.h}`).join('、') || '无可用余板';
  pushLog(next, `${dirText}余板 ${target.w}×${target.h}，基准边净尺寸 ${s} mm（锯缝 ${next.kerf} mm），得到：${pieces}。`);
  recomputeCompleted(next);
  return { state: next, kept, rest };
}

/** 领板：余板尺寸与指定板件（方向固定）完全相符时可领，并记录该板件在原板上的位置。 */
export function claimPart(state: AppState, boardId: number, partId: number): AppState {
  const board = state.boards.find((b) => b.id === boardId);
  const part = state.parts.find((p) => p.id === partId);
  if (!board || !part) throw new Error('板件或余板不存在');
  if (board.disabled) throw new Error('该余板已因瑕疵停用，不能领板');
  if (part.claimed) throw new Error('该板件已领走');
  if (board.w !== part.w || board.h !== part.h) {
    throw new Error(`余板 ${board.w}×${board.h} 与板件 ${part.w}×${part.h} 尺寸不符（方向固定，不可旋转）`);
  }

  const next = structuredClone(state);
  next.boards = next.boards.filter((b) => b.id !== boardId);
  const targetPart = next.parts.find((p) => p.id === partId)!;
  targetPart.claimed = true;
  next.claims.push({
    id: claimSeq++,
    boardId: board.id,
    partId: targetPart.id,
    partName: targetPart.name,
    x: board.x,
    y: board.y,
    w: board.w,
    h: board.h,
    returned: false,
  });
  pushLog(next, `领走 ${targetPart.name}（${targetPart.w}×${targetPart.h} mm），消耗余板 #${board.id}，位置 (${board.x},${board.y})。`);
  recomputeCompleted(next);
  return next;
}

export interface DefectInput {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DefectResult {
  state: AppState;
  /** 本次登记导致停用的余板号 */
  disabledBoardIds: number[];
  /** 本次登记退回的已领板件记录 */
  returnedClaims: ClaimRecord[];
}

/**
 * 登记原板矩形瑕疵（整毫米，原点为原板左下角）。
 *
 * - 只受理完整落在原板内、左下 < 右上且有面积的矩形。
 * - 按余板与已领板在原板上的实际位置判断，重叠面积 > 0 才受损。
 * - 受损余板停用（退出实切、领板、刻度计算）。
 * - 受损已领板记入退回清单、板件恢复待领；坏料停用，同一块坏料只处置一次。
 */
export function registerDefect(state: AppState, input: DefectInput): DefectResult {
  const { x1, y1, x2, y2 } = input;
  const allInt = [x1, y1, x2, y2].every((v) => Number.isInteger(v));
  if (!allInt) throw new Error('瑕疵坐标必须是整数毫米');
  if (x1 < 0 || y1 < 0 || x2 > state.originalW || y2 > state.originalH) {
    throw new Error(`瑕疵必须完整落在原板 ${state.originalW}×${state.originalH} mm 内`);
  }
  if (x2 <= x1 || y2 <= y1) throw new Error('瑕疵矩形须有面积：右上角坐标应大于左下角');

  const rect = { x1, y1, x2, y2 };
  const defectId = defectSeq++;
  const next: AppState = structuredClone(state);
  next.defects.push({ id: defectId, ...rect });

  // 受损余板：停用，退出实切 / 领板 / 刻度计算。停用过的板再次被覆盖也只在首次处置。
  const disabledBoardIds: number[] = [];
  for (const board of next.boards) {
    if (board.disabled) continue;
    if (overlapArea(rect, board) > 0) {
      board.disabled = true;
      disabledBoardIds.push(board.id);
    }
  }

  // 受损已领板：退回清单 + 板件恢复待领 + 坏料停用（只处置一次）。
  const newReturns: ClaimRecord[] = [];
  for (const claim of next.claims) {
    if (claim.returned) continue;
    if (overlapArea(rect, claim) > 0) {
      claim.returned = true;
      claim.returnedBy = defectId;
      newReturns.push(claim);
      const part = next.parts.find((p) => p.id === claim.partId);
      if (part) part.claimed = false;
    }
  }

  const area = (x2 - x1) * (y2 - y1);
  const parts: string[] = [];
  parts.push(
    disabledBoardIds.length > 0
      ? `停用余板 ${disabledBoardIds.map((id) => `#${id}`).join('、')}`
      : '无余板受损',
  );
  if (newReturns.length > 0) {
    parts.push(
      `退回 ${newReturns.map((c) => `原余板#${c.boardId} ${c.partName}`).join('、')}，对应板件恢复待领`,
    );
  } else {
    parts.push('无已领板件受损');
  }
  pushLog(next, `登记瑕疵 #${defectId}：(${x1},${y1})–(${x2},${y2})，面积 ${area} mm²；${parts.join('；')}。`);

  // 板件恢复待领时重新打开工作台；完工状态按当前板件重新判定。
  recomputeCompleted(next);
  return { state: next, disabledBoardIds, returnedClaims: newReturns };
}

export interface PartOption {
  part: Part;
  index: number;
}

export function remainingParts(state: AppState): PartOption[] {
  return state.parts
    .map((part, index) => ({ part, index }))
    .filter(({ part }) => !part.claimed);
}

export function remainingMask(state: AppState): number {
  let mask = 0;
  state.parts.forEach((p, i) => {
    if (!p.claimed) mask |= 1 << i;
  });
  return mask;
}

export function buildPacker(state: AppState): Packer {
  const solverParts: SolverPart[] = state.parts.map((p) => ({ w: p.w, h: p.h }));
  return new Packer(solverParts, state.kerf);
}

export interface ScaleAdvice {
  scales: number[];
  ranges: ScaleRange[];
}

/** 选定板号、切向（与余板）后，重算全部可行刻度并合并区间。 */
export function adviseScales(state: AppState, boardId: number, partIndex: number, direction: 'V' | 'H'): ScaleAdvice {
  const boards = activeBoards(state);
  const board = boards.find((b) => b.id === boardId);
  if (!board) return { scales: [], ranges: [] };
  const packer = buildPacker(state);
  const mask = remainingMask(state);
  const boardSizes = boards.map((b) => ({ w: b.w, h: b.h }));
  const boardSize = boardSizes[boards.findIndex((b) => b.id === boardId)];
  const scales = computeScales(packer, boardSize, boardSizes, partIndex, mask, direction);
  return { scales, ranges: mergeRanges(scales) };
}

/** 当前状态下，未领板件是否还能用未停用的余板做齐。 */
export function isStillFeasible(state: AppState): boolean {
  const mask = remainingMask(state);
  if (mask === 0) return true;
  const packer = buildPacker(state);
  return packer.feasibleAcrossBoards(
    activeBoards(state).map((b) => ({ w: b.w, h: b.h })),
    mask,
  );
}

export interface ClaimCandidate {
  board: Board;
  part: Part;
}

/** 全部尺寸相符的（未停用余板, 未领板件）配对，供网页直接领板。 */
export function claimCandidates(state: AppState): ClaimCandidate[] {
  const out: ClaimCandidate[] = [];
  for (const board of activeBoards(state)) {
    for (const part of state.parts) {
      if (!part.claimed && board.w === part.w && board.h === part.h) {
        out.push({ board, part });
      }
    }
  }
  return out;
}

export interface ValidationError {
  field: string;
  message: string;
}

export function validateInputs(
  kerf: number,
  boardW: number,
  boardH: number,
  parts: { w: number; h: number }[],
): ValidationError[] {
  const errors: ValidationError[] = [];
  const int1to1200 = (v: number) => Number.isInteger(v) && v >= 1 && v <= MAX_EDGE;
  if (!Number.isInteger(kerf) || kerf < 0 || kerf > MAX_EDGE) errors.push({ field: 'kerf', message: '锯缝宽度须为 0..1200 的整数' });
  if (!int1to1200(boardW)) errors.push({ field: 'boardW', message: '余板宽须为 1..1200 的整数' });
  if (!int1to1200(boardH)) errors.push({ field: 'boardH', message: '余板高须为 1..1200 的整数' });
  if (parts.length < 1 || parts.length > MAX_PARTS) errors.push({ field: 'parts', message: `板件数量须为 1..${MAX_PARTS} 件` });
  parts.forEach((p, i) => {
    if (!int1to1200(p.w)) errors.push({ field: `part${i}w`, message: `第 ${i + 1} 件宽须为 1..1200 的整数` });
    if (!int1to1200(p.h)) errors.push({ field: `part${i}h`, message: `第 ${i + 1} 件高须为 1..1200 的整数` });
  });
  return errors;
}
