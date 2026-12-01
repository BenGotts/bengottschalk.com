/** A 3×3 (or 2×2) last-layer case looks the same from any of the four sides: a U turn before and after. */
export const LAST_LAYER_ADJUSTMENTS = {
  before: ["", "U", "U2", "U'"],
  after: ["", "U", "U2", "U'"],
} as const;
