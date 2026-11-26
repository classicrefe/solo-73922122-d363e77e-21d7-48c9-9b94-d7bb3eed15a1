import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SetupForm, type SetupData } from './components/SetupForm';
import { Workshop } from './components/Workshop';
import { createInitialState, validateInputs, type AppState } from './core/state';
import './styles.css';

function App() {
  const [state, setState] = useState<AppState | null>(null);

  const handleStart = (data: SetupData) => {
    const errors = validateInputs(
      data.kerf,
      data.boardW,
      data.boardH,
      data.parts.map((p) => ({ w: p.w, h: p.h })),
    );
    if (errors.length > 0) return;
    setState(createInitialState(data.kerf, data.boardW, data.boardH, data.parts));
  };

  const body = useMemo(() => {
    if (!state) {
      return (
        <div className="card">
          <h2>一、录入余板与板件</h2>
          <SetupForm onStart={handleStart} />
        </div>
      );
    }
    return <Workshop state={state} onChange={setState} onReset={() => setState(null)} />;
  }, [state]);

  return (
    <div className="page">
      <header>
        <h1>余板裁板刻度计算器</h1>
        <p className="subtitle">贯穿整板的横切 / 纵切 · 整数毫米 · 方向固定 · 锯缝可越过板边修边</p>
      </header>
      {body}
      <footer>
        基准边：纵切量左侧净宽，横切量下侧净高。刻度含义为「这一锯之后，手头余板仍能做齐全部未领板件」。
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
