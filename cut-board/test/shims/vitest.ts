/**
 * vitest API 的薄垫片，基于 node:test + node:assert。
 * 仅实现本项目测试用到的 API，使同一套测试可在无 tinypool 的环境中运行。
 */
import { describe as nodeDescribe, it as nodeIt, before as nodeBefore, after as nodeAfter, beforeEach as nodeBeforeEach, afterEach as nodeAfterEach } from 'node:test';
import assert from 'node:assert/strict';

export const describe = nodeDescribe;
export const it = nodeIt;
export const test = nodeIt;
export const before = nodeBefore;
export const after = nodeAfter;
export const beforeEach = nodeBeforeEach;
export const afterEach = nodeAfterEach;

function deepEqual(actual: unknown, expected: unknown): boolean {
  try {
    assert.deepStrictEqual(actual, expected);
    return true;
  } catch {
    return false;
  }
}

export const expect = (actual: unknown) => {
  const api = {
    toBe(expected: unknown) {
      assert.strictEqual(actual, expected);
    },
    toEqual(expected: unknown) {
      assert.deepStrictEqual(actual, expected);
    },
    toStrictEqual(expected: unknown) {
      assert.deepStrictEqual(actual, expected);
    },
    toMatchObject(expected: Record<string, unknown>) {
      const obj = actual as Record<string, unknown>;
      for (const [k, v] of Object.entries(expected)) {
        assert.deepStrictEqual(obj[k], v);
      }
    },
    toBeTruthy() {
      assert.ok(actual);
    },
    toBeFalsy() {
      assert.ok(!actual);
    },
    toBeNull() {
      assert.strictEqual(actual, null);
    },
    toBeUndefined() {
      assert.strictEqual(actual, undefined);
    },
    toBeDefined() {
      assert.notStrictEqual(actual, undefined);
    },
    toHaveLength(len: number) {
      assert.strictEqual((actual as Array<unknown>).length, len);
    },
    toBeGreaterThan(n: number) {
      assert.ok((actual as number) > n, `expected ${actual} > ${n}`);
    },
    toBeLessThan(n: number) {
      assert.ok((actual as number) < n, `expected ${actual} < ${n}`);
    },
    toContain(item: unknown) {
      assert.ok((actual as Array<unknown>).includes(item));
    },
    toThrow(matcher?: RegExp | string) {
      assert.throws(actual as () => unknown, (err: Error) => {
        if (matcher instanceof RegExp) return matcher.test(err.message);
        if (typeof matcher === 'string') return err.message.includes(matcher);
        return true;
      });
    },
  };
  return Object.assign(api, {
    not: {
      toBe(expected: unknown) {
        assert.notStrictEqual(actual, expected);
      },
      toEqual(expected: unknown) {
        assert.ok(!deepEqual(actual, expected));
      },
    },
  });
};

export const vi = {
  fn: () => () => undefined,
};
