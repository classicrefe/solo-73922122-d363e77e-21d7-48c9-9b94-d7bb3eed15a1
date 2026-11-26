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

/** 手头余板（矩形） */
export interface Board {
  id: number;
  w: number;
  h: number;
}

export interface AppState {
  kerf: number;
  boards: Board[];
  parts: Part[];
  /** 操作流水（登记实切 / 领板） */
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
