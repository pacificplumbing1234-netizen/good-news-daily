/**
 * A tiny vibration on Android phones (iPhones have no web vibration). Browsers
 * refuse it until the reader has tapped the page at least once, so check first
 * instead of letting the browser log a refusal.
 */
export function buzz(pattern: number | number[]): void {
  if (typeof navigator.vibrate !== "function") return;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (activation && !activation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // not allowed here: no buzz
  }
}
