import { useMemo, useState } from 'react';
import {
  adviseScales,
  applyCut,
  claimCandidates,
  claimPart,
  isStillFeasible,
  remainingParts,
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
  const remaining = remainingParts(state);
  const [boardId, setBoardId] = useState<number | ''>(state.boards[0]?.id ?? '');
  const [partIndex, setPartIndex] = useState<number | ''>(remaining[0]?.index ?? '');
  const [direction, setDirection] = useState<CutDirection>('V');
  const [actualS, setActualS] = useState('');
  const [actionError, setActionError] = useState('');

  const selectedBoard =
    state.boards.find((b) => b.id === boardId) ?? state.boards[0] ?? null;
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

  if (state.completed) {
    return (
      <div className="card">
        <div className="banner banner-done">
          <strong>完工：</strong>全部 {state.parts.length} 件板件均已领齐，裁切任务结束。
        </div>
        <LogPanel state={state} />
        <div className="row-actions">
          <button className="btn" onClick={onReset}>
            录入新任务
          </button>
        </div>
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

        {state.boards.length === 0 && (
          <div className="banner banner-warn">手头已无余板，却还有未领板件。只能录入新任务。</div>
        )}

        {state.boards.length > 0 && (
          <>
        <div className="form-grid">
          <label>
            选择余板
            <select value={effectiveBoardId} onChange={(e) => setBoardId(Number(e.target.value))}>
              {state.boards.map((b) => (
                <option key={b.id} value={b.id}>
                  余板 #{b.id}：{b.w} × {b.h} mm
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
          <p className="empty">当前没有与未领板件尺寸完全相符的余板（方向固定，不可旋转）。先裁切修出对应尺寸。</p>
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

      <div className="card">
        <h2>当前状态</h2>
        <div className="status-grid">
          <div>
            <h3>手头余板（{state.boards.length} 块）</h3>
            <ul className="plain-list">
              {state.boards.map((b) => (
                <li key={b.id}>
                  余板 #{b.id}：{b.w} × {b.h} mm
                </li>
              ))}
            </ul>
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
