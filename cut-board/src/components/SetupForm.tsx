import { useState } from 'react';
import { MAX_PARTS } from '../core/state';

export interface PartInput {
  name: string;
  w: number;
  h: number;
}

export interface SetupData {
  kerf: number;
  boardW: number;
  boardH: number;
  parts: PartInput[];
}

interface Props {
  onStart: (data: SetupData) => void;
}

function toInt(v: string): number {
  if (v.trim() === '') return Number.NaN;
  const n = Number(v);
  return Number.isInteger(n) ? n : Number.NaN;
}

export function SetupForm({ onStart }: Props) {
  const [kerf, setKerf] = useState('3');
  const [boardW, setBoardW] = useState('1200');
  const [boardH, setBoardH] = useState('600');
  const [rows, setRows] = useState<{ name: string; w: string; h: string }[]>([
    { name: '1#', w: '400', h: '300' },
    { name: '2#', w: '300', h: '200' },
  ]);
  const [error, setError] = useState('');

  const updateRow = (i: number, patch: Partial<{ name: string; w: string; h: string }>) => {
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    if (rows.length >= MAX_PARTS) return;
    setRows((rs) => [...rs, { name: `${rs.length + 1}#`, w: '', h: '' }]);
  };

  const removeRow = (i: number) => {
    setRows((rs) => rs.filter((_, idx) => idx !== i).map((r, idx) => ({ ...r, name: r.name || `${idx + 1}#` })));
  };

  const submit = () => {
    const parts: PartInput[] = rows.map((r, i) => ({
      name: r.name.trim() || `${i + 1}#`,
      w: toInt(r.w),
      h: toInt(r.h),
    }));
    const data: SetupData = { kerf: toInt(kerf), boardW: toInt(boardW), boardH: toInt(boardH), parts };
    const errors = validate(data);
    if (errors.length) {
      setError(errors.join('；'));
      return;
    }
    setError('');
    onStart(data);
  };

  const validate = (d: SetupData): string[] => {
    const msgs: string[] = [];
    const edge = (v: number) => Number.isInteger(v) && v >= 1 && v <= 1200;
    if (!Number.isInteger(d.kerf) || d.kerf < 0 || d.kerf > 1200) msgs.push('锯缝宽度须为 0–1200 的整数');
    if (!edge(d.boardW)) msgs.push('余板宽须为 1–1200 的整数');
    if (!edge(d.boardH)) msgs.push('余板高须为 1–1200 的整数');
    if (d.parts.length < 1) msgs.push('至少录入 1 件板件');
    d.parts.forEach((p, i) => {
      if (!edge(p.w) || !edge(p.h)) msgs.push(`第 ${i + 1} 件板件长宽须为 1–1200 的整数`);
    });
    return msgs;
  };

  return (
    <div className="setup">
      <div className="form-grid">
        <label>
          锯缝宽度（mm）
          <input type="number" min={0} max={1200} step={1} value={kerf} onChange={(e) => setKerf(e.target.value)} />
        </label>
        <label>
          余板宽 W（mm，水平）
          <input type="number" min={1} max={1200} step={1} value={boardW} onChange={(e) => setBoardW(e.target.value)} />
        </label>
        <label>
          余板高 H（mm，竖直）
          <input type="number" min={1} max={1200} step={1} value={boardH} onChange={(e) => setBoardH(e.target.value)} />
        </label>
      </div>

      <table className="parts-table">
        <thead>
          <tr>
            <th>板号</th>
            <th>宽 w（水平，mm）</th>
            <th>高 h（竖直，mm）</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input value={r.name} onChange={(e) => updateRow(i, { name: e.target.value })} />
              </td>
              <td>
                <input type="number" min={1} max={1200} step={1} value={r.w} onChange={(e) => updateRow(i, { w: e.target.value })} />
              </td>
              <td>
                <input type="number" min={1} max={1200} step={1} value={r.h} onChange={(e) => updateRow(i, { h: e.target.value })} />
              </td>
              <td>
                <button className="btn btn-ghost" onClick={() => removeRow(i)} disabled={rows.length <= 1}>
                  删除
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="row-actions">
        <button className="btn" onClick={addRow} disabled={rows.length >= MAX_PARTS}>
          增加板件（最多 {MAX_PARTS} 件）
        </button>
        <button className="btn btn-primary" onClick={submit}>
          开始算刻度
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
