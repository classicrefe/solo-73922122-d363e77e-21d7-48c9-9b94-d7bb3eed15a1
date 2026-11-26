/**
 * 网页级交互测试：在 jsdom 中挂载真实生产构建（dist），
 * 走完「录入 → 查刻度 → 切换切向 → 登记实切（含锯偏提示）→ 领板 → 完工」。
 * 运行：npm run build && npx tsx test/dom.test.ts
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, type DOMWindow } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { clickReact, flush, setReactInput } from './helpers/dom.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
const jsFile = html.match(/src="(\/assets\/[^"]+\.js)"/)![1];
const jsCode = readFileSync(path.join(root, 'dist', jsFile), 'utf8');

let dom: JSDOM;
let win: DOMWindow;
let document: Document;
const button = (text: string): HTMLButtonElement => {
  const el = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  assert.ok(el, `按钮「${text}」存在`);
  return el as HTMLButtonElement;
};

const radio = (text: string): HTMLInputElement => {
  const el = ([...document.querySelectorAll('input[type=radio]')] as HTMLInputElement[]).find((r) =>
    r.parentElement?.textContent?.includes(text),
  );
  assert.ok(el, `单选项「${text}」存在`);
  return el;
};

const cutInput = (): HTMLInputElement => document.querySelector('.cut-register input') as HTMLInputElement;

describe('网页交互（jsdom 挂载真实构建产物）', () => {
  before(async () => {
    dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
    win = dom.window;
    document = win.document;
    // jsdom 不提供 structuredClone；应用状态为纯可序列化数据，用 JSON 深拷贝垫片。
    win.eval('globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v));');
    win.eval(jsCode);
    await flush(50);
  });

  after(() => dom.window.close());

  it('录入页渲染并可进入工作台', async () => {
    assert.ok(document.querySelector('h1')?.textContent?.includes('余板裁板'));
    clickReact(win, button('开始算刻度'));
    await flush();
    assert.ok(document.body.textContent?.includes('选板号与切向'));
  });

  it('默认纵切任务显示可行刻度区间 400–897', () => {
    const text = document.body.textContent!;
    assert.ok(text.includes('可行整数刻度'));
    assert.ok(text.includes('400') && text.includes('897'), text);
  });

  it('切换到横切后刻度随切向变为 300–397', async () => {
    clickReact(win, radio('横切'));
    await flush();
    const text = document.body.textContent!;
    assert.ok(text.includes('300') && text.includes('397'), text);
    // 切回纵切供后续步骤。
    clickReact(win, radio('纵切'));
    await flush();
  });

  it('登记区间外实切出现锯偏提示，并按实切更新余板', async () => {
    setReactInput(win, cutInput(), '123');
    await flush();
    assert.ok(document.body.textContent?.includes('疑似锯偏'));

    clickReact(win, button('按实切更新余板'));
    await flush();
    const text = document.body.textContent!;
    // 1200 板 → 123×600 与 (1200-3-123)=1074×600。
    assert.ok(text.includes('123 × 600'), text);
    assert.ok(text.includes('1074 × 600'), text);
  });

  it('在 1074 板上修出 400×300 并领走 1#', async () => {
    const boardSelect = document.querySelectorAll('select')[0] as HTMLSelectElement;
    setReactInput(
      win,
      boardSelect,
      [...boardSelect.options].find((o) => o.textContent?.includes('1074'))!.value,
    );
    await flush();

    setReactInput(win, cutInput(), '400');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    // 选 400×600 板，横切修高 300。
    const sel2 = document.querySelectorAll('select')[0] as HTMLSelectElement;
    setReactInput(
      win,
      sel2,
      [...sel2.options].find((o) => o.textContent?.includes('400 × 600'))!.value,
    );
    await flush();
    clickReact(win, radio('横切'));
    await flush();
    setReactInput(win, cutInput(), '300');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    assert.ok([...document.querySelectorAll('button')].some((b) => b.textContent?.includes('领走 1#')));
    clickReact(win, button('领走 1#'));
    await flush();
    assert.ok(document.body.textContent?.includes('已领'));
  });

  it('继续修出 300×200 领走 2#，页面显示完工', async () => {
    // 选一块放得下 300×200 的余板，纵切修宽。
    const boardSelect = document.querySelectorAll('select')[0] as HTMLSelectElement;
    const target = [...boardSelect.options].find((o) => {
      const m = o.textContent?.match(/(\d+) × (\d+)/);
      return m && Number(m[1]) >= 300 && Number(m[2]) >= 200;
    })!;
    setReactInput(win, boardSelect, target.value);
    await flush();
    clickReact(win, radio('纵切'));
    await flush();
    setReactInput(win, cutInput(), '300');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    // 选 300×600 条，横切修高 200。
    const sel2 = document.querySelectorAll('select')[0] as HTMLSelectElement;
    setReactInput(
      win,
      sel2,
      [...sel2.options].find((o) => o.textContent?.includes('300 × 600'))!.value,
    );
    await flush();
    clickReact(win, radio('横切'));
    await flush();
    setReactInput(win, cutInput(), '200');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    assert.ok([...document.querySelectorAll('button')].some((b) => b.textContent?.includes('领走 2#')));
    clickReact(win, button('领走 2#'));
    await flush();
    assert.ok(document.body.textContent?.includes('完工'), document.body.textContent ?? '');
  });
});

describe('网页交互：完工后补记瑕疵 → 退回 → 重新打开 → 补领', () => {
  const defectInputs = (): HTMLInputElement[] =>
    [...document.querySelectorAll('#defect-panel input[type=number]')] as HTMLInputElement[];

  it('完工后仍显示瑕疵登记入口', () => {
    assert.ok(document.getElementById('defect-panel'), '完工页应保留瑕疵登记面板');
    assert.strictEqual(defectInputs().length, 4);
  });

  it('登记盖住已领 2# 位置的瑕疵，2# 列入退回清单并恢复待领', async () => {
    // 2# 领自原板位置 (529,0) 的 300×200 区域；瑕疵 (600,10)-(620,30) 与它重叠。
    const [x1, y1, x2, y2] = defectInputs();
    setReactInput(win, x1, '600');
    setReactInput(win, y1, '10');
    setReactInput(win, x2, '620');
    setReactInput(win, y2, '30');
    await flush();
    clickReact(win, button('登记瑕疵并处置'));
    await flush(60);

    const text = document.body.textContent!;
    assert.ok(text.includes('退回清单'), text);
    assert.ok(text.includes('2#'), text);
    assert.ok(text.includes('恢复待领') || text.includes('工作台重新打开'), text);
    // 完工被重新打开：回到工作台，板件 2# 待领。
    assert.ok(text.includes('选板号与切向'), text);
    assert.ok(!text.includes('全部 2 件板件均已领齐'), text);
    // 退回清单按原余板号 + 板件号展示。
    assert.ok(/原余板 #\d+/.test(text), text);
  });

  it('用另一块余板补出 300×200，重新领走 2# 并再次完工', async () => {
    // 选 400×297 余板（原板位置 126,303），纵切修宽 300。
    const boardSelect = document.querySelectorAll('select')[0] as HTMLSelectElement;
    const target = [...boardSelect.options].find((o) => o.textContent?.includes('400 × 297'))!;
    assert.ok(target, '补领用的 400×297 余板仍在');
    setReactInput(win, boardSelect, target.value);
    await flush();
    clickReact(win, radio('纵切'));
    await flush();
    setReactInput(win, cutInput(), '300');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    // 300×297 条横切修高 200。
    const sel2 = document.querySelectorAll('select')[0] as HTMLSelectElement;
    setReactInput(
      win,
      sel2,
      [...sel2.options].find((o) => o.textContent?.includes('300 × 297'))!.value,
    );
    await flush();
    clickReact(win, radio('横切'));
    await flush();
    setReactInput(win, cutInput(), '200');
    await flush();
    clickReact(win, button('按实切更新余板'));
    await flush();

    const claimBtn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('领走 2#'));
    assert.ok(claimBtn, '补出的 300×200 余板可领 2#');
    clickReact(win, claimBtn!);
    await flush(60);
    assert.ok(document.body.textContent?.includes('完工'), document.body.textContent ?? '');
  });

  it('重复登记同一位置瑕疵不会重复退回', async () => {
    const [x1, y1, x2, y2] = defectInputs();
    setReactInput(win, x1, '600');
    setReactInput(win, y1, '10');
    setReactInput(win, x2, '630');
    setReactInput(win, y2, '40');
    await flush();
    clickReact(win, button('登记瑕疵并处置'));
    await flush(60);
    const text = document.body.textContent!;
    // 补领的 2# 位于别处 (126,303)，再次盖住旧位置不应退回它。
    assert.ok(!text.includes('工作台重新打开'), text);
    assert.ok(text.includes('全部 2 件板件均已领齐'), text);
  });
});
