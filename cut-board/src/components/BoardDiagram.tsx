import type { Board, CutDirection, Part } from '../core/types';
import type { ScaleRange } from '../core/packer';

interface Props {
  board: Board;
  direction: CutDirection;
  kerf: number;
  part: Part;
  ranges: ScaleRange[];
  actualS: number | null;
}

const VIEW_W = 460;
const VIEW_H = 260;
const PAD = 34;

export function BoardDiagram({ board, direction, kerf, part, ranges, actualS }: Props) {
  const innerW = VIEW_W - PAD * 2;
  const innerH = VIEW_H - PAD * 2;
  const scale = Math.min(innerW / board.w, innerH / board.h);
  const rectW = board.w * scale;
  const rectH = board.h * scale;
  const x0 = PAD + (innerW - rectW) / 2;
  const y0 = PAD + (innerH - rectH) / 2;

  const displayS = actualS ?? ranges[0]?.from ?? null;
  const kerfPx = Math.max(kerf * scale, kerf > 0 ? 1.5 : 0);

  let cutLine: JSX.Element | null = null;
  if (displayS !== null) {
    if (direction === 'V') {
      const cx = x0 + displayS * scale;
      cutLine = (
        <g>
          <rect x={cx} y={y0} width={kerfPx} height={rectH} fill="#d9480f" opacity={0.85} />
          <text x={cx} y={y0 - 8} textAnchor="middle" className="svg-label">
            s={displayS}
          </text>
        </g>
      );
    } else {
      // 下侧为基准边，净尺寸自下而上量。
      const cy = y0 + rectH - displayS * scale;
      cutLine = (
        <g>
          <rect x={x0} y={cy - kerfPx} width={rectW} height={kerfPx} fill="#d9480f" opacity={0.85} />
          <text x={x0 + rectW + 6} y={cy + 4} className="svg-label">
            s={displayS}
          </text>
        </g>
      );
    }
  }

  return (
    <div className="diagram">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="余板裁切示意">
        <rect x={x0} y={y0} width={rectW} height={rectH} fill="#e7f5ff" stroke="#1971c2" strokeWidth={2} />
        {/* 基准边加粗 */}
        {direction === 'V' ? (
          <line x1={x0} y1={y0} x2={x0} y2={y0 + rectH} stroke="#1864ab" strokeWidth={4} />
        ) : (
          <line x1={x0} y1={y0 + rectH} x2={x0 + rectW} y2={y0 + rectH} stroke="#1864ab" strokeWidth={4} />
        )}
        {cutLine}
        <text x={x0 + rectW / 2} y={y0 + rectH + 22} textAnchor="middle" className="svg-dim">
          {board.w} mm
        </text>
        <text x={x0 - 10} y={y0 + rectH / 2} textAnchor="middle" className="svg-dim" transform={`rotate(-90 ${x0 - 10} ${y0 + rectH / 2})`}>
          {board.h} mm
        </text>
        <text x={x0 + 8} y={y0 + 16} className="svg-note">
          {direction === 'V' ? '基准边（左）' : '基准边（下）'}
        </text>
      </svg>
      <p className="hint">
        蓝边为基准边，橙带为锯缝（宽 {kerf} mm）。所选 {part.name}（{part.w}×{part.h}）需落在基准边一侧净料内；
        {actualS === null ? '图中锯线位于首个可行刻度。' : '图中锯线为登记的实切位置。'}
      </p>
    </div>
  );
}
