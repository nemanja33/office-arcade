// Data only. Clean, office-safe prompts and canned answers for the placeholder game.

export const PROMPTS: readonly string[] = [
  'The worst thing to hear right after "Can everyone see my screen?"',
  'A new rule for the shared office fridge',
  'What the meeting could have been instead of a meeting',
  "The most suspicious item on this week's expense report",
  'A motivational poster for the break room',
  'What the printer is really thinking',
  'The unwritten rule of the parking lot',
  'A title for the sequel to "Quarterly Planning"',
  'What the office plant has seen',
  'The least helpful out-of-office message',
];

/** Used for bots, for players who disconnect mid-write and for players who run out of time. */
export const CANNED_ANSWERS: readonly string[] = [
  'Have you tried turning it off and on again?',
  'Per my last email',
  'Let us circle back on that',
  'I was on mute',
  'It works on my machine',
  'Synergy, mostly',
  'That is a feature, not a bug',
  'Can we take this offline?',
  'Sorry, I was typing in the wrong window',
  'Free pizza in the kitchen',
];
