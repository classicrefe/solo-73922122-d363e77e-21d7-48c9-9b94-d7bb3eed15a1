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
