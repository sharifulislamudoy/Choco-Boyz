/** Every number used by the rankings lives here. */
export const POINTS = {
  run: 1,
  fourBonus: 1,
  sixBonus: 2,
  thirty: 5,
  fifty: 10,
  hundred: 25,
  duck: -3,
  wicket: 20,
  threeWickets: 10,
  fiveWickets: 20,
  maiden: 8,
  catch: 8,
  stumping: 8,
  runOut: 8,
  sharedRunOut: 4,
  playerOfMatch: 15,
} as const

export const POINT_ROWS: [string, string][] = [
  ['Each run', `+${POINTS.run}`],
  ['Four / Six bonus', `+${POINTS.fourBonus} / +${POINTS.sixBonus}`],
  ['30 / 50 / 100 runs (highest only)', `+${POINTS.thirty} / +${POINTS.fifty} / +${POINTS.hundred}`],
  ['Duck (out for 0)', `${POINTS.duck}`.replace('-', '−')],
  ['Wicket', `+${POINTS.wicket}`],
  ['3 / 5 wickets (highest only)', `+${POINTS.threeWickets} / +${POINTS.fiveWickets}`],
  ['Maiden over', `+${POINTS.maiden}`],
  ['Catch / Stumping', `+${POINTS.catch} each`],
  ['Run out / shared run out', `+${POINTS.runOut} / +${POINTS.sharedRunOut}`],
  ['Player of the Match', `+${POINTS.playerOfMatch}`],
]
