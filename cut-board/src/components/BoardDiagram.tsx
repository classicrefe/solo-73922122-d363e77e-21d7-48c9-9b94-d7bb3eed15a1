import type { Board, CutDirection, Defect, Part } from '../core/types';
import type { ScaleRange } from '../core/packer';

interface Props {
  board: Board;
  direction: CutDirection;
  kerf: number;
  part: Part;
  ranges: ScaleRange[];
  actualS: number | null;
  defects: Defect[];
  originalW: number;
  originalH: number;
}

const VIEW_W = 520;
const VIEW_H = 280;
const PAD = 34;

export function BoardDiagram({
  board,
  direction,
  kerf,
  part,
  ranges,
  actualS,
  defects,
  originalW,
  originalH,
}: Props) {
  const innerW = VIEW_W - PAD * 2;
  const innerH = VIEW_H - PAD * 2;
  // 以原板为画布，才能看出余板与原板瑕疵的实际相对位置。
  const scale = Math.min(innerW / originalW, innerH / originalH);
  const origW = originalW * scale;
  const origH = originalH * scale;
  const x0 = PAD + (innerW - origW) / 2;
  const y0 = PAD + (innerH - origH) / 2;

  // 原板坐标 → 屏幕坐标（原点为左下角，屏幕上 y 向下）。
  const sx = (x: number) => x0 + x * scale;
  const sy = (y: number) => y0 + origH - y * scale;

  const boardX = sx(board.x);
  const boardY = sy(board.y + board.h);
  const boardW = board.w * scale;
  const boardH = board.h * scale;

  const displayS = actualS ?? ranges[0]?.from ?? null;
  const kerfPx = Math.max(kerf * scale, kerf > 0 ? 1.5 : 0);

  let cutLine: JSX.Element | null = null;
  if (displayS !== null) {
    if (direction === 'V') {
      const cx = sx(board.x + displayS);
      cutLine = (
        <g>
          <rect x={cx} y={boardY} width={kerfPx} height={boardH} fill="#d9480f" opacity={0.85} />
          <text x={cx} y={boardY - 8} textAnchor="middle" className="svg-label">
            s={displayS}
          </text>
        </g>
      );
    } else {
      // 下侧为基准边，净尺寸自下而上量。
      const cy = sy(board.y + displayS);
      cutLine = (
        <g>
          <rect x={boardX} y={cy - kerfPx} width={boardW} height={kerfPx} fill="#d9480f" opacity={0.85} />
          <text x={boardX + boardW + 6} y={cy + 4} className="svg-label">
            s={displayS}
          </text>
        </g>
      );
    }
  }

  const showOriginal = originalW !== board.w || originalH !== board.h || board.x !== 0 || board.y !== 0;

  return (
    <div className="diagram">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="余板裁切示意">
        {showOriginal && (
          <rect
            x={x0}
            y={y0}
            width={origW}
            height={origH}
            fill="#f8f9fa"
            stroke="#adb5bd"
            strokeDasharray="5 4"
            strokeWidth={1.5}
          />
        )}
        <rect x={boardX} y={boardY} width={boardW} height={boardH} fill="#e7f5ff" stroke="#1971c2" strokeWidth={2} />
        {/* 瑕疵（原板坐标） */}
        {defects.map((d) => (
          <rect
            key={d.id}
            x={sx(d.x1)}
            y={sy(d.y2)}
            width={(d.x2 - d.x1) * scale}
            height={(d.y2 - d.y1) * scale}
            fill="#fa5252"
            fillOpacity={0.35}
            stroke="#c92a2a"
            strokeWidth={1.5}
          />
        ))}
        {/* 基准边加粗 */}
        {direction === 'V' ? (
          <line x1={boardX} y1={boardY} x2={boardX} y2={boardY + boardH} stroke="#1864ab" strokeWidth={4} />
        ) : (
          <line x1={boardX} y1={boardY + boardH} x2={boardX + boardW} y2={boardY + boardH} stroke="#1864ab" strokeWidth={4} />
        )}
        {cutLine}
        <text x={boardX + boardW / 2} y={boardY + boardH + 18} textAnchor="middle" className="svg-dim">
          {board.w} mm
        </text>
        <text
          x={boardX - 10}
          y={boardY + boardH / 2}
          textAnchor="middle"
          className="svg-dim"
          transform={`rotate(-90 ${boardX - 10} ${boardY + boardH / 2})`}
        >
          {board.h} mm
        </text>
        <text x={boardX + 8} y={boardY + 16} className="svg-note">
          {direction === 'V' ? '基准边（左）' : '基准边（下）'}
        </text>
        {showOriginal && (
          <text x={x0 + origW} y={y0 + origH + 16} textAnchor="end" className="svg-note">
            原板 {originalW}×{originalH}，余板位置 ({board.x},{board.y})
          </text>
        )}
      </svg>
      <p className="hint">
        蓝边为基准边，橙带为锯缝（宽 {kerf} mm），红色为已登记瑕疵。所选 {part.name}（{part.w}×{part.h}）需落在基准边一侧净料内；
        {actualS === null ? '图中锯线位于首个可行刻度。' : '图中锯线为登记的实切位置。'}
      </p>
    </div>
  );
}
