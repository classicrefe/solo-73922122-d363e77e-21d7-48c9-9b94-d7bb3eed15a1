import type { AppState, Board, CutInput, CutResult, Part } from './types';
import { Packer, computeScales, mergeRanges, type ScaleRange, type SolverPart } from './packer';

export type { AppState, Board, CutDirection, CutInput, CutResult, Part } from './types';

export const MAX_PARTS = 6;
export const MAX_EDGE = 1200;

let boardSeq = 1;
let logSeq = 1;

function nextBoardId(): number {
  return boardSeq++;
}

export function createInitialState(kerf: number, boardW: number, boardH: number, parts: Omit<Part, 'id' | 'claimed'>[]): AppState {
  boardSeq = 1;
  logSeq = 1;
  return {
    kerf,
    boards: [{ id: nextBoardId(), w: boardW, h: boardH }],
    parts: parts.map((p, i) => ({ ...p, id: i, claimed: false })),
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

/** 登记一次贯穿实切。即使锯偏（s 不在推荐刻度内）也按实测净尺寸更新余板。 */
export function applyCut(state: AppState, input: CutInput): CutResult {
  const board = state.boards.find((b) => b.id === input.boardId);
  if (!board) throw new Error('余板不存在');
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
    if (s > 0) kept = { id: nextBoardId(), w: s, h: target.h };
    if (far > 0) rest = { id: nextBoardId(), w: far, h: target.h };
  } else {
    if (s > 0) kept = { id: nextBoardId(), w: target.w, h: s };
    if (far > 0) rest = { id: nextBoardId(), w: target.w, h: far };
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

/** 领板：余板尺寸与指定板件（方向固定）完全相符时可领。 */
export function claimPart(state: AppState, boardId: number, partId: number): AppState {
  const board = state.boards.find((b) => b.id === boardId);
  const part = state.parts.find((p) => p.id === partId);
  if (!board || !part) throw new Error('板件或余板不存在');
  if (part.claimed) throw new Error('该板件已领走');
  if (board.w !== part.w || board.h !== part.h) {
    throw new Error(`余板 ${board.w}×${board.h} 与板件 ${part.w}×${part.h} 尺寸不符（方向固定，不可旋转）`);
  }

  const next = structuredClone(state);
  next.boards = next.boards.filter((b) => b.id !== boardId);
  const targetPart = next.parts.find((p) => p.id === partId)!;
  targetPart.claimed = true;
  pushLog(next, `领走 ${targetPart.name}（${targetPart.w}×${targetPart.h} mm），消耗同尺寸余板一块。`);
  recomputeCompleted(next);
  return next;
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
  const board = state.boards.find((b) => b.id === boardId);
  if (!board) return { scales: [], ranges: [] };
  const packer = buildPacker(state);
  const mask = remainingMask(state);
  const boardSizes = state.boards.map((b) => ({ w: b.w, h: b.h }));
  const boardSize = boardSizes[state.boards.findIndex((b) => b.id === boardId)];
  const scales = computeScales(packer, boardSize, boardSizes, partIndex, mask, direction);
  return { scales, ranges: mergeRanges(scales) };
}

/** 当前状态下，未领板件是否还能用手头余板做齐。 */
export function isStillFeasible(state: AppState): boolean {
  const mask = remainingMask(state);
  if (mask === 0) return true;
  const packer = buildPacker(state);
  return packer.feasibleAcrossBoards(
    state.boards.map((b) => ({ w: b.w, h: b.h })),
    mask,
  );
}

export interface ClaimCandidate {
  board: Board;
  part: Part;
}

/** 全部尺寸相符的（余板, 板件）配对，供网页直接领板。 */
export function claimCandidates(state: AppState): ClaimCandidate[] {
  const out: ClaimCandidate[] = [];
  for (const board of state.boards) {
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
