export const ADMIN_ABSENT_BUFFER = 3;
export type AttendanceBufferMode = 'true' | 'admin';

export interface AttendanceCalculation {
  percentage: number;
  isAbove: boolean;
  message: string;
  value: number;
  effectivePresent: number;
  effectiveAbsent: number;
  bufferApplied: number;
}

/**
 * Calculate attendance metrics against the 75% threshold.
 * When bufferClasses > 0 (e.g. 3 for IISERB admin buffer), up to bufferClasses
 * absent sessions are counted as present before checking 75%.
 * P = True present classes
 * T = Total conducted classes
 */
export function calculateAttendance(
  P: number,
  T: number,
  bufferClasses: number = 0
): AttendanceCalculation {
  const safeT = Math.max(0, Math.round(T));
  const safeP = Math.max(0, Math.min(safeT, Math.round(P)));
  const safeBuffer = Math.max(0, Math.round(bufferClasses));
  const actualAbsent = safeT - safeP;

  if (safeT === 0) {
    return {
      percentage: 100,
      isAbove: true,
      message: 'No classes conducted yet.',
      value: 0,
      effectivePresent: 0,
      effectiveAbsent: 0,
      bufferApplied: 0,
    };
  }

  const bufferApplied = Math.min(safeBuffer, actualAbsent);
  const effectivePresent = safeP + bufferApplied;
  const effectiveAbsent = actualAbsent - bufferApplied;
  const percentage = (effectivePresent / safeT) * 100;

  // Exact 75% integer check: effectivePresent / safeT >= 3/4 <=> 4 * effectivePresent >= 3 * safeT
  const isAbove = 4 * effectivePresent >= 3 * safeT;

  if (isAbove) {
    // Largest integer x >= 0 where future (P + min(B, A + x)) / (T + x) >= 3/4
    const maxBufferedPresent = safeP + safeBuffer;
    const x = Math.max(0, Math.floor((4 * maxBufferedPresent - 3 * safeT) / 3));
    const suffix = safeBuffer > 0 ? ` (with ${safeBuffer}-class admin buffer)` : '';
    const message =
      x > 0
        ? `You can miss up to ${x} more ${x === 1 ? 'class' : 'classes'} before dropping below 75%${suffix}.`
        : safeBuffer > 0
          ? `Allowed with ${safeBuffer}-class admin buffer, but your next absence drops you below 75%.`
          : `You cannot miss any classes. Your next absence will drop you below 75%.`;
    return {
      percentage,
      isAbove,
      message,
      value: x,
      effectivePresent,
      effectiveAbsent,
      bufferApplied,
    };
  } else {
    // Smallest integer y >= 0 consecutive attends where 4 * (effectivePresent + y) >= 3 * (safeT + y)
    const y = Math.max(0, 3 * safeT - 4 * effectivePresent);
    const suffix = safeBuffer > 0 ? ` (with ${safeBuffer}-class admin buffer)` : '';
    const message = `You must attend the next ${y} ${y === 1 ? 'class' : 'classes'} consecutively to recover to 75% attendance${suffix}.`;
    return {
      percentage,
      isAbove,
      message,
      value: y,
      effectivePresent,
      effectiveAbsent,
      bufferApplied,
    };
  }
}
