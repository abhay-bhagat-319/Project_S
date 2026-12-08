/**
 * Pure TypeScript Code 128 (Auto B/C) barcode encoder matching ISO/IEC 15417.
 * Produces optimal start/shift sequences (e.g. Start C + Code B for 5-digit roll numbers)
 * identically to IISER Bhopal physical student ID cards.
 */

// 0..105: 6 bar/space module widths (sum = 11); 106: Stop symbol (7 elements, sum = 13)
export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const CODE_C_SWITCH = 99;
const CODE_B_SWITCH = 100;
const START_B = 104;
const START_C = 105;
const STOP = 106;

export interface BarcodeBar {
  x: number;
  width: number;
}

export interface EncodedBarcode {
  bars: BarcodeBar[];
  totalModules: number;
  values: number[];
}

function countLeadingDigits(str: string, start: number): number {
  let count = 0;
  for (let i = start; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/**
 * Encodes a printable ASCII string using optimal Code 128B/128C switching.
 * Returns individual dark bar rectangles in module units for crisp SVG rendering.
 */
export function encodeCode128(input: string): EncodedBarcode {
  const sanitized = (input || '').replace(/[^\x20-\x7E]/g, '').trim() || '0';
  const values: number[] = [];

  const leadingDigits = countLeadingDigits(sanitized, 0);
  const startWithC = leadingDigits >= 4 || (leadingDigits === 2 && sanitized.length === 2);

  let mode: 'B' | 'C' = startWithC ? 'C' : 'B';
  values.push(startWithC ? START_C : START_B);

  let i = 0;
  while (i < sanitized.length) {
    if (mode === 'C') {
      const remDigits = countLeadingDigits(sanitized, i);
      if (remDigits >= 2) {
        values.push(parseInt(sanitized.slice(i, i + 2), 10));
        i += 2;
      } else {
        values.push(CODE_B_SWITCH);
        mode = 'B';
      }
    } else {
      const remDigits = countLeadingDigits(sanitized, i);
      if (remDigits >= 4 && (remDigits % 2 === 0 || i + remDigits < sanitized.length)) {
        values.push(CODE_C_SWITCH);
        mode = 'C';
      } else {
        const charCode = sanitized.charCodeAt(i);
        values.push(Math.max(0, Math.min(94, charCode - 32)));
        i += 1;
      }
    }
  }

  let weightedSum = values[0];
  for (let idx = 1; idx < values.length; idx++) {
    weightedSum += idx * values[idx];
  }
  const checksum = weightedSum % 103;
  values.push(checksum, STOP);

  const bars: BarcodeBar[] = [];
  let cursor = 0;
  for (const val of values) {
    const pattern = CODE128_PATTERNS[val];
    for (let p = 0; p < pattern.length; p++) {
      const width = Number(pattern[p]);
      if (p % 2 === 0) {
        bars.push({ x: cursor, width });
      }
      cursor += width;
    }
  }

  return { bars, totalModules: cursor, values };
}
