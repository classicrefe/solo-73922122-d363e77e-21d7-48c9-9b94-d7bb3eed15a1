import type { DOMWindow } from 'jsdom';

/** 让 React 18 捕获受控输入：用原生 setter 赋值后派发 input/change 事件。 */
export function setReactInput(
  win: DOMWindow,
  el: HTMLInputElement | HTMLSelectElement,
  value: string,
): void {
  const proto =
    el instanceof win.HTMLSelectElement ? win.HTMLSelectElement.prototype : win.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  setter.call(el, value);
  const eventType = el instanceof win.HTMLSelectElement ? 'change' : 'input';
  el.dispatchEvent(new win.Event(eventType, { bubbles: true }));
}

/** 单选/复选按钮用原生 click，jsdom 会处理互斥并触发 React onChange。 */
export function clickReact(win: DOMWindow, el: Element): void {
  const maybeClickable = el as HTMLElement;
  if (typeof maybeClickable.click === 'function') {
    maybeClickable.click();
  } else {
    el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  }
}

export const flush = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));
