// Code asks the clock for "now" instead of calling Date.now() itself, so
// tests can freeze or move time.
export const systemClock = { now: () => Date.now(), iso: () => new Date().toISOString() };

export function fakeClock(startMs = Date.parse('2026-12-01T09:00:00Z')) {
  let t = startMs;
  return {
    now: () => t,
    iso: () => new Date(t).toISOString(),
    set(ms) { t = ms; },
    advance(ms) { t += ms; },
    advanceMinutes(m) { t += m * 60_000; },
    advanceDays(d) { t += d * 86_400_000; },
  };
}
