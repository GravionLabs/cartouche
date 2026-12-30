// Throwaway, for the measurement of #704 only: which of the tried ways a build has.
export const TRY = {
  /** A: a line whose drawn values did not change keeps its object. */
  keepLines: false as boolean,
  /** A2: together with A, the input `fCache` of `<f-flow>`. */
  fCache: false as boolean,
  /** B: cards without contents while their text is below 4 px on the screen. */
  bareCards: false as boolean,
};
