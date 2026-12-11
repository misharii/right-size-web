import { test } from 'node:test';
import assert from 'node:assert/strict';
import { co2 } from '@tgwf/co2';

// Guards the constants the site and the paper rely on.
const model = new co2({ model: 'swd', version: 4 });

test('SWDM v4: about 0.148 g per MB at the global grid average', () => {
  assert.ok(Math.abs(model.perByte(1e6, false) - 0.1482) < 0.001);
});

test("EFWA's 0.35 g limit is about 2.4 MB", () => {
  const g = model.perByte(2.4e6, false);
  assert.ok(g > 0.34 && g < 0.37, String(g));
});
