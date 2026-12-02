export interface EpisodeGridKeyInput {
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
  currentIndex: number;
  totalCount: number;
  columns: number;
  isDrawer: boolean;
}

export type EpisodeGridNavDecision =
  | { action: 'focus'; index: number }
  | { action: 'stay' }
  | { action: 'open_sidebar' }
  | { action: 'passthrough' };

/**
 * Deterministic 2D grid D-pad navigation for Series Episode cards
 * (both 4-column Details grid and 3-column In-Player Episodes Drawer).
 *
 * - ArrowRight / ArrowLeft traverse episodes strictly in linear order (1 -> 2 -> 3 -> ... -> N)
 *   so incomplete bottom rows never jump diagonally upward and drawers never leak into header buttons.
 * - ArrowDown / ArrowUp move by exact column stride; row 0 ArrowUp passes through to Season tabs,
 *   and bottom-row ArrowDown passes through to Cast/Similar on Details (or stays put in Drawer).
 */
export function resolveEpisodeGridNavigation(
  input: EpisodeGridKeyInput
): EpisodeGridNavDecision {
  const { key, currentIndex, totalCount, isDrawer } = input;
  const cols = Math.max(1, Math.floor(input.columns || 1));
  if (totalCount <= 0 || currentIndex < 0 || currentIndex >= totalCount) {
    return { action: 'passthrough' };
  }

  if (key === 'ArrowRight') {
    if (currentIndex + 1 < totalCount) {
      return { action: 'focus', index: currentIndex + 1 };
    }
    return { action: 'stay' };
  }

  if (key === 'ArrowLeft') {
    if (currentIndex > 0) {
      return { action: 'focus', index: currentIndex - 1 };
    }
    return isDrawer ? { action: 'stay' } : { action: 'open_sidebar' };
  }

  if (key === 'ArrowDown') {
    if (currentIndex + cols < totalCount) {
      return { action: 'focus', index: currentIndex + cols };
    }
    const curRow = Math.floor(currentIndex / cols);
    const lastRow = Math.floor((totalCount - 1) / cols);
    if (curRow < lastRow) {
      return { action: 'focus', index: totalCount - 1 };
    }
    return isDrawer ? { action: 'stay' } : { action: 'passthrough' };
  }

  // ArrowUp
  if (currentIndex - cols >= 0) {
    return { action: 'focus', index: currentIndex - cols };
  }
  return { action: 'passthrough' };
}

/**
 * Counts how many episode cards sit on the first visual row using their bounding top coordinates.
 */
export function inferGridColumnCount(tops: number[], tolerancePx = 22): number {
  if (!tops || tops.length === 0) return 1;
  const firstTop = tops[0];
  let count = 0;
  for (let i = 0; i < tops.length; i++) {
    if (Math.abs(tops[i] - firstTop) <= tolerancePx) {
      count += 1;
    } else {
      break;
    }
  }
  return Math.max(1, count);
}
