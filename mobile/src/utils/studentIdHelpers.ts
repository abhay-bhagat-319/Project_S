import type { ProfileData } from '../services/CacheService';

export type IdCardSide = 'front' | 'back' | 'both';

// ISO/IEC 7810 ID-1 (CR-80: 85.6mm x 53.98mm) scaled cleanly at 300 DPI base
export const ID_CARD_W = 1012;
export const ID_CARD_H = 638;
export const ID_BOTH_GAP = 48;
export const ID_EXPORT_SCALE = 2;

export function formatIdDisplayName(portalName: string): string {
  const trimmed = (portalName || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Unknown Student';
  const parts = trimmed.split(' ');
  if (parts.length <= 1) return trimmed;
  // Shiksha stores names Surname-first ("Surname First Middle"); rotate to First Middle Surname
  return [...parts.slice(1), parts[0]].join(' ');
}

export function resolveIdProgramLabel(
  profile: Pick<ProfileData, 'admProgram' | 'program' | 'dept'>
): string {
  return profile.program || profile.admProgram || profile.dept || 'Not synced';
}

export function getIdCardDimensions(side: IdCardSide) {
  const width = ID_CARD_W;
  const height = side === 'both' ? ID_CARD_H * 2 + ID_BOTH_GAP : ID_CARD_H;
  return {
    viewWidth: width,
    viewHeight: height,
    exportWidth: width * ID_EXPORT_SCALE,
    exportHeight: height * ID_EXPORT_SCALE,
  };
}
