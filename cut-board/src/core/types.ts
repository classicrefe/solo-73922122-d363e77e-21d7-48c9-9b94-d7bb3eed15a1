/**
 * 领域模型
 *
 * 坐标约定（方向固定，板件不旋转）：
 * - 板件的 w（宽）沿水平方向，h（高）沿竖直方向。
 * - 纵切（V）：沿竖直方向贯穿整板，按左侧基准边量净尺寸 s。
 * - 横切（H）：沿水平方向贯穿整板，按下侧基准边量净尺寸 s。
 *
 * 所有尺寸均为整数毫米。
 */

export type CutDirection = 'V' | 'H';

/** 待领板件 */
export interface Part {
  id: number;
  /** 板件名称，如 1# */
  name: string;
  /** 水平方向长度（宽），毫米 */
  w: number;
  /** 竖直方向长度（高），毫米 */
  h: number;
  /** 是否已被领走 */
  claimed: boolean;
}

/**
 * 手头余板（矩形）。
 * x / y 为该余板左下角在原板坐标系中的位置（原点为原板左下角），
 * 裁切后子板会继承实际位置，用于判断瑕疵与余板/已领板是否真正重叠。
 */
export interface Board {
  id: number;
  w: number;
  h: number;
  x: number;
  y: number;
  /** 已因原板瑕疵停用：退出实切、领板与刻度计算 */
  disabled: boolean;
}

/** 原板上的矩形瑕疵，坐标为整毫米，原点为原板左下角。 */
export interface Defect {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** 一次领板留下的记录：板件在被领走时占据的原板矩形。 */
export interface ClaimRecord {
  id: number;
  /** 原余板号（领走该板件时消耗的余板） */
  boardId: number;
  partId: number;
  /** 板件号（名称） */
  partName: string;
  /** 板件所在原板矩形 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 已被瑕疵退回：该坏料停用，板件恢复待领 */
  returned: boolean;
  /** 触发退回的瑕疵编号 */
  returnedBy?: number;
}

export interface AppState {
  kerf: number;
  /** 原板尺寸（瑕疵坐标的合法范围） */
  originalW: number;
  originalH: number;
  boards: Board[];
  parts: Part[];
  /** 已登记的矩形瑕疵 */
  defects: Defect[];
  /** 历次领板（含被瑕疵退回的坏料） */
  claims: ClaimRecord[];
  /** 操作流水（登记实切 / 领板 / 瑕疵处置） */
  log: LogEntry[];
  completed: boolean;
}

export interface LogEntry {
  id: number;
  text: string;
}

export interface CutInput {
  boardId: number;
  direction: CutDirection;
  /** 基准边一侧实测净尺寸（整数毫米） */
  s: number;
}

export interface CutResult {
  state: AppState;
  /** 基准边一侧留下的板（可能为 null，例如整板被锯缝吃掉的极端情况） */
  kept: Board | null;
  /** 另一侧的板（可能为 null） */
  rest: Board | null;
}
