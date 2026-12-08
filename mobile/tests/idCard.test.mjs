import assert from 'node:assert/strict';
import test from 'node:test';

const { CODE128_PATTERNS, encodeCode128 } = await import(
  new URL('../src/utils/Code128.ts', import.meta.url).href
);
const { formatIdDisplayName, getIdCardDimensions, resolveIdProgramLabel } = await import(
  new URL('../src/utils/studentIdHelpers.ts', import.meta.url).href
);

test('CODE128_PATTERNS satisfies ISO/IEC 15417 structural & parity invariants', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  const seen = new Set();

  for (let idx = 0; idx < 107; idx++) {
    const pat = CODE128_PATTERNS[idx];
    assert.ok(!seen.has(pat), `duplicate pattern at ${idx}`);
    seen.add(pat);

    const digits = pat.split('').map(Number);
    if (idx < 106) {
      assert.equal(digits.length, 6, `idx ${idx} length`);
      assert.equal(digits.reduce((a, b) => a + b, 0), 11, `idx ${idx} sum`);
      const barSum = digits[0] + digits[2] + digits[4];
      assert.equal(barSum % 2, 0, `idx ${idx} even bar parity`);
    } else {
      assert.equal(pat, '2331112');
      assert.equal(digits.reduce((a, b) => a + b, 0), 13);
    }
  }
});

test('encodeCode128("24401") matches exact physical IISERB ID card bar sequence', () => {
  const res = encodeCode128('24401');
  assert.deepEqual(res.values, [105, 24, 40, 100, 17, 62, 106]);
  assert.equal(res.bars.length, 22);
  assert.equal(res.totalModules, 79);
});

test('encodeCode128 handles even digits, alphanumeric rolls, and fallback cleanly', () => {
  const even6 = encodeCode128('244012');
  assert.deepEqual(even6.values.slice(0, 4), [105, 24, 40, 12]);

  const alnum = encodeCode128('24BTECH01');
  assert.equal(alnum.values[0], 104);

  const fallback = encodeCode128('');
  assert.equal(fallback.values[0], 104);
});

test('studentIdHelpers always format First-Name-First, current program, and CR-80 export dims', () => {
  assert.equal(formatIdDisplayName('Doe John Jane'), 'John Jane Doe');
  assert.equal(formatIdDisplayName('Plato'), 'Plato');
  assert.equal(formatIdDisplayName(''), 'Unknown Student');

  const prof = { admProgram: 'BS-MS (Dual Degree)', program: 'B.Tech.', dept: 'Data Science and Engineering' };
  assert.equal(resolveIdProgramLabel(prof), 'B.Tech.');
  assert.equal(resolveIdProgramLabel({ dept: 'Physics' }), 'Physics');

  const front = getIdCardDimensions('front');
  assert.equal(front.exportWidth, 2024);
  assert.equal(front.exportHeight, 1276);

  const both = getIdCardDimensions('both');
  assert.equal(both.exportWidth, 2024);
  assert.equal(both.exportHeight, 2648);
});
