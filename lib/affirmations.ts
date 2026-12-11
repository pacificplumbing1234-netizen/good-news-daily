// The end screen's closing words: one affirmation per edition, the same for
// every reader that day, rotating through the list so none repeats for about
// two months. Hand-written (no AI), short enough to sit large in the serif.
// House rules: no em dashes, curly apostrophes, no famous quotes.
// To add or edit a line, change this list; order matters only for variety
// (neighbors should feel different).

export const AFFIRMATIONS: readonly string[] = [
  "Good things are happening. You just saw the proof.",
  "Hope is a habit. You just practiced it.",
  "The world is better than the headlines make it look.",
  "Small wins add up to big change.",
  "You can care about the world and still feel good about it.",
  "Somewhere today, someone is making things better. Why not you?",
  "Progress is quiet. That’s why it’s worth looking for.",
  "What you pay attention to grows.",
  "Every good story started with someone who didn’t give up.",
  "Kindness is contagious. Pass some on today.",
  "Better is possible. It’s happening right now.",
  "Carry one good thing with you today.",
  "The helpers are everywhere, once you start looking.",
  "Problems are real. So are the people solving them.",
  "You’re allowed to start the day with good news.",
  "There are more good people than you think.",
  "One good thing can change someone’s whole day.",
  "The future is being built by people who believe in it.",
  "Optimism isn’t naive. It’s how things get done.",
  "Big change grows from small, steady steps.",
  "Be the good news in someone’s day.",
  "Notice the good. It’s always there.",
  "Every day, the world gets a little more right.",
  "Your hope matters more than you know.",
  "Good things grow where people show up.",
  "Change starts with someone deciding it can.",
  "A brighter world is a team effort. Welcome to the team.",
  "There’s more good going on than any one feed can hold.",
  "Starting with hope makes the whole day lighter.",
  "Choose to notice what’s going right.",
  "Today, look for the good. You’ll find it.",
  "Every sunrise is another chance to do some good.",
  "Good news is real news.",
  "The world needs your hope. Keep it close.",
  "Progress loves patience.",
  "You don’t have to fix everything. Just add a little good.",
  "Cheer for the wins, big and small.",
  "Somewhere, a problem just got a little smaller.",
  "Your good mood is a gift to everyone you meet.",
  "Believe in better. Plenty of people are building it.",
  "The good stuff is worth slowing down for.",
  "A little hope goes a long way.",
  "Each good deed starts a ripple.",
  "Things are improving in more ways than we notice.",
  "Today is a good day to be kind.",
  "The world is full of quiet heroes.",
  "Good news, shared, becomes more good news.",
  "Your outlook shapes your day. Make it a bright one.",
  "People do amazing things every single day.",
  "Hope isn’t wishful thinking. It’s paying attention.",
  "Let today’s good news set the tone.",
  "The best is still being built.",
  "Every act of care counts, even the small ones.",
  "You started your day with something good. That matters.",
  "Light is easier to see once you look for it.",
  "Good news travels far when you pass it on.",
  "The world keeps finding ways to heal.",
  "Generous people are changing things everywhere.",
  "Take this good feeling with you.",
  "Every day brings new reasons for hope.",
];

/** Whole days since 1970-01-01 for a YYYY-MM-DD date. */
function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** The affirmation for an edition date. Stable, so server and browser agree. */
export function affirmationFor(date: string): string {
  const n = dayNumber(date);
  const i = ((Number.isFinite(n) ? n : 0) % AFFIRMATIONS.length + AFFIRMATIONS.length) % AFFIRMATIONS.length;
  return AFFIRMATIONS[i];
}
