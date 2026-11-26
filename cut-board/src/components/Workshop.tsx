import { useMemo, useState } from 'react';
import {
  activeBoards,
  adviseScales,
  applyCut,
  claimCandidates,
  claimPart,
  disabledBoards,
  isStillFeasible,
  registerDefect,
  remainingParts,
  returnedClaims,
  type AppState,
} from '../core/state';
import type { CutDirection } from '../core/types';
import { BoardDiagram } from './BoardDiagram';

interface Props {
  state: AppState;
  onChange: (s: AppState) => void;
  onReset: () => void;
}

export function Workshop({ state, onChange, onReset }: Props) {
  const active = useMemo(() => activeBoards(state), [state]);
  const disabled = useMemo(() => disabledBoards(state), [state]);
  const returned = useMemo(() => returnedClaims(state), [state]);
  const remaining = remainingParts(state);
  const [boardId, setBoardId] = useState<number | ''>(active[0]?.id ?? '');
  const [partIndex, setPartIndex] = useState<number | ''>(remaining[0]?.index ?? '');
  const [direction, setDirection] = useState<CutDirection>('V');
  const [actualS, setActualS] = useState('');
  const [actionError, setActionError] = useState('');

  const selectedBoard = active.find((b) => b.id === boardId) ?? active[0] ?? null;
  const selectedPart =
    remaining.find((r) => r.index === partIndex) ?? remaining[0] ?? null;
  const effectiveBoardId: number | '' = selectedBoard ? selectedBoard.id : '';
  const effectivePartIndex: number | '' = selectedPart ? selectedPart.index : '';

  const advice = useMemo(() => {
    if (effectiveBoardId === '' || effectivePartIndex === '') return { scales: [], ranges: [] };
    return adviseScales(state, effectiveBoardId as number, effectivePartIndex as number, direction);
  }, [state, effectiveBoardId, effectivePartIndex, direction]);

  const feasible = useMemo(() => isStillFeasible(state), [state]);
  const candidates = useMemo(() => claimCandidates(state), [state]);

  const resetCutInput = () => setActualS('');

  const registerCut = () => {
    setActionError('');
    if (effectiveBoardId === '' || effectivePartIndex === '') {
      setActionError('请先选择余板和板号。');
      return;
    }
    const s = Number(actualS);
    if (!Number.isInteger(s)) {
      setActionError('实切净尺寸必须是整数毫米。');
      return;
    }
    try {
      const result = applyCut(state, { boardId: effectiveBoardId as number, direction, s });
      onChange(result.state);
      resetCutInput();
    } catch (e) {
      setActionError((e as Error).message);
    }
  };

  const doClaim = (bId: number, pId: number) => {
    setActionError('');
    try {
      onChange(claimPart(state, bId, pId));
    } catch (e) {
      setActionError((e as Error).message);
    }
  };

  const defectPanel = (
    <DefectPanel
      state={state}
      onChange={onChange}
      returned={returned}
      disabled={disabled}
    />
  );

  if (state.completed) {
    return (
      <div className="workshop">
        <div className="card">
          <div className="banner banner-done">
            <strong>完工：</strong>全部 {state.parts.length} 件板件均已领齐，裁切任务结束。
          </div>
          <p className="hint">若完工后才发现原板有瑕疵，可在下方补记；受损板件会自动恢复待领并重新打开工作台。</p>
          <div className="row-actions">
            <button className="btn" onClick={onReset}>
              录入新任务
            </button>
          </div>
          <LogPanel state={state} />
        </div>
        {defectPanel}
      </div>
    );
  }

  const edgeLimit = selectedBoard ? (direction === 'V' ? selectedBoard.w : selectedBoard.h) : 0;
  const parsedS = Number(actualS);
  const sOutsideAdvice =
    actualS !== '' && Number.isInteger(parsedS) && advice.scales.length > 0 && !advice.scales.includes(parsedS);

  return (
    <div className="workshop">
      <div className="card">
        <div className="card-head">
          <h2>二、选板号与切向，查可行刻度</h2>
          <button className="btn btn-ghost" onClick={onReset}>
            录入新任务
          </button>
        </div>

        {!feasible && (
          <div className="banner banner-warn">
            当前手头余板已<strong>无法做齐</strong>全部未领板件（方向固定、贯穿切）。请检查实切记录，或录入新任务。
          </div>
        )}

        {returned.length > 0 && (
          <div className="banner banner-warn">
            已有 <strong>{returned.length} 件</strong>已领板件因原板瑕疵被退回（{returned.map((c) => `${c.partName}`).join('、')}），
            对应板件已恢复待领，请用其余可用余板补领。
          </div>
        )}

        {active.length === 0 && (
          <div className="banner banner-warn">手头已无可用余板，却还有未领板件。只能录入新任务。</div>
        )}

        {active.length > 0 && (
          <>
        <div className="form-grid">
          <label>
            选择余板
            <select value={effectiveBoardId} onChange={(e) => setBoardId(Number(e.target.value))}>
              {active.map((b) => (
                <option key={b.id} value={b.id}>
                  余板 #{b.id}：{b.w} × {b.h} mm（原板位置 {b.x},{b.y}）
                </option>
              ))}
            </select>
          </label>
          <label>
            选择板号
            <select
              value={effectivePartIndex}
              onChange={(e) => setPartIndex(e.target.value === '' ? '' : Number(e.target.value))}
            >
              {remaining.map(({ part, index }) => (
                <option key={part.id} value={index}>
                  {part.name}：{part.w} × {part.h} mm
                </option>
              ))}
            </select>
          </label>
          <label>
            切向（贯穿整板）
            <div className="radio-row">
              <label className="radio">
                <input type="radio" checked={direction === 'V'} onChange={() => setDirection('V')} />
                纵切（量左侧净宽）
              </label>
              <label className="radio">
                <input type="radio" checked={direction === 'H'} onChange={() => setDirection('H')} />
                横切（量下侧净高）
              </label>
            </div>
          </label>
        </div>

        {selectedBoard && selectedPart && (
          <BoardDiagram
            board={selectedBoard}
            direction={direction}
            kerf={state.kerf}
            part={selectedPart.part}
            ranges={advice.ranges}
            actualS={actualS === '' ? null : parsedS}
            defects={state.defects}
            originalW={state.originalW}
            originalH={state.originalH}
          />
        )}

        <div className="scales-box">
          <h3>可行整数刻度（基准边净尺寸 mm）</h3>
          {advice.ranges.length === 0 ? (
            <p className="empty">没有可行刻度：该板此切向下，没有任何整数净尺寸能保证剩余板件做齐。</p>
          ) : (
            <div className="range-chips">
              {advice.ranges.map((r, i) => (
                <span key={i} className="chip">
                  {r.from === r.to ? `${r.from}` : `${r.from} – ${r.to}`}
                  <em>（{r.to - r.from + 1} 个刻度）</em>
                </span>
              ))}
            </div>
          )}
          {advice.ranges.length > 1 && <p className="hint">各区间互不相连，区间外的整数刻度均不可行。</p>}
        </div>

        <div className="form-grid cut-register">
          <label>
            登记实切：基准边实测净尺寸 s（0 – {edgeLimit} mm，整数）
            <input
              type="number"
              min={0}
              max={edgeLimit}
              step={1}
              value={actualS}
              onChange={(e) => setActualS(e.target.value)}
            />
          </label>
          <div className="register-actions">
            <button className="btn btn-primary" onClick={registerCut} disabled={actualS === ''}>
              按实切更新余板
            </button>
          </div>
        </div>
        {sOutsideAdvice && <p className="warn-text">注意：{parsedS} mm 不在推荐刻度内（疑似锯偏），系统仍将按实切尺寸更新余板并重算。</p>}
        {actionError && <p className="error">{actionError}</p>}
          </>
        )}
      </div>

      <div className="card">
        <h2>三、领板（尺寸相符的余板 → 指定板件）</h2>
        {candidates.length === 0 ? (
          <p className="empty">当前没有与未领板件尺寸完全相符的未停用余板（方向固定，不可旋转）。先裁切修出对应尺寸。</p>
        ) : (
          <table className="parts-table">
            <thead>
              <tr>
                <th>余板</th>
                <th>板件</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map(({ board, part }) => (
                <tr key={`${board.id}-${part.id}`}>
                  <td>
                    余板 #{board.id}：{board.w} × {board.h} mm
                  </td>
                  <td>
                    {part.name}：{part.w} × {part.h} mm
                  </td>
                  <td>
                    <button className="btn btn-primary" onClick={() => doClaim(board.id, part.id)}>
                      领走 {part.name}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {defectPanel}

      <div className="card">
        <h2>当前状态</h2>
        <div className="status-grid">
          <div>
            <h3>可用余板（{active.length} 块）</h3>
            <ul className="plain-list">
              {active.map((b) => (
                <li key={b.id}>
                  余板 #{b.id}：{b.w} × {b.h} mm，原板位置 ({b.x},{b.y})
                </li>
              ))}
            </ul>
            {disabled.length > 0 && (
              <>
                <h3>瑕疵停用（{disabled.length} 块）</h3>
                <ul className="plain-list">
                  {disabled.map((b) => (
                    <li key={b.id} className="disabled">
                      余板 #{b.id}：{b.w} × {b.h} mm（停用）
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div>
            <h3>板件清单（{state.parts.filter((p) => p.claimed).length}/{state.parts.length} 已领）</h3>
            <ul className="plain-list">
              {state.parts.map((p) => (
                <li key={p.id} className={p.claimed ? 'claimed' : ''}>
                  {p.name}：{p.w} × {p.h} mm {p.claimed ? '✔ 已领' : '待领'}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <LogPanel state={state} />
      </div>
    </div>
  );
}

interface DefectPanelProps {
  state: AppState;
  onChange: (s: AppState) => void;
  returned: ReturnType<typeof returnedClaims>;
  disabled: ReturnType<typeof disabledBoards>;
}

function DefectPanel({ state, onChange, returned, disabled }: DefectPanelProps) {
  const [x1, setX1] = useState('');
  const [y1, setY1] = useState('');
  const [x2, setX2] = useState('');
  const [y2, setY2] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = () => {
    setError('');
    setNotice('');
    const nums = [x1, y1, x2, y2].map((v) => (v.trim() === '' ? Number.NaN : Number(v)));
    if (nums.some((n) => !Number.isInteger(n))) {
      setError('四个坐标都必须填写整数毫米。');
      return;
    }
    try {
      const [a, b, c, d] = nums;
      const result = registerDefect(state, { x1: a, y1: b, x2: c, y2: d });
      onChange(result.state);
      const bits: string[] = [];
      if (result.disabledBoardIds.length > 0) bits.push(`停用余板 ${result.disabledBoardIds.map((id) => `#${id}`).join('、')}`);
      if (result.returnedClaims.length > 0) {
        bits.push(
          `退回 ${result.returnedClaims.map((r) => `原余板#${r.boardId} ${r.partName}`).join('、')}`,
        );
        bits.push('相应板件已恢复待领，工作台重新打开');
      }
      setNotice(bits.length > 0 ? `瑕疵已登记：${bits.join('；')}。` : '瑕疵已登记：没有余板或已领板件与之重叠。');
      setX1('');
      setY1('');
      setX2('');
      setY2('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="card" id="defect-panel">
      <h2>四、登记原板瑕疵</h2>
      <p className="hint">
        以原板左下角为原点，填写瑕疵矩形左下角 (x1, y1) 与右上角 (x2, y2)，整毫米。只受理完整落在原板
        {state.originalW}×{state.originalH} mm 内、且有面积的矩形。按每块余板与已领板在原板上的实际位置判断，
        重叠面积大于 0 才算受损；受损余板退出实切、领板和刻度计算，受损已领板列入退回清单、板件恢复待领。
      </p>
      <div className="form-grid defect-form">
        <label>
          左下角 x1
          <input type="number" step={1} min={0} max={state.originalW} value={x1} onChange={(e) => setX1(e.target.value)} />
        </label>
        <label>
          左下角 y1
          <input type="number" step={1} min={0} max={state.originalH} value={y1} onChange={(e) => setY1(e.target.value)} />
        </label>
        <label>
          右上角 x2
          <input type="number" step={1} min={0} max={state.originalW} value={x2} onChange={(e) => setX2(e.target.value)} />
        </label>
        <label>
          右上角 y2
          <input type="number" step={1} min={0} max={state.originalH} value={y2} onChange={(e) => setY2(e.target.value)} />
        </label>
        <div className="register-actions">
          <button className="btn btn-primary" onClick={submit}>
            登记瑕疵并处置
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      {state.defects.length > 0 && (
        <div className="defect-lists">
          <div>
            <h3>已登记瑕疵（{state.defects.length} 处）</h3>
            <ul className="plain-list">
              {state.defects.map((d) => (
                <li key={d.id}>
                  瑕疵 #{d.id}：({d.x1},{d.y1})–({d.x2},{d.y2})，面积 {(d.x2 - d.x1) * (d.y2 - d.y1)} mm²
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>退回清单（{returned.length} 件坏料）</h3>
            {returned.length === 0 ? (
              <p className="empty">暂无已领板件被瑕疵退回。</p>
            ) : (
              <ul className="plain-list">
                {returned.map((c) => (
                  <li key={c.id} className="returned">
                    原余板 #{c.boardId} · 板件 {c.partName}：位置 ({c.x},{c.y})，{c.w}×{c.h} mm（坏料停用，由瑕疵 #{c.returnedBy} 退回）
                  </li>
                ))}
              </ul>
            )}
          </div>
          {disabled.length > 0 && (
            <div>
              <h3>已停用余板（{disabled.length} 块）</h3>
              <ul className="plain-list">
                {disabled.map((b) => (
                  <li key={b.id} className="disabled">
                    余板 #{b.id}：{b.w} × {b.h} mm，原板位置 ({b.x},{b.y})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LogPanel({ state }: { state: AppState }) {
  return (
    <div className="log">
      <h3>操作流水</h3>
      <ol>
        {state.log.map((entry) => (
          <li key={entry.id}>{entry.text}</li>
        ))}
      </ol>
    </div>
  );
}
