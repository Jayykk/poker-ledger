/**
 * Time the app was actually running. A phone suspends the page while the app
 * is in the background, but the wall clock goes on: back after five minutes,
 * a 10 s timeout is long overdue and fires before the work it guards had a
 * chance to continue. Counted in short ticks, a suspended stretch adds at most
 * MAX_STEP_MS however long it was.
 */
export const TICK_MS = 500;
const MAX_STEP_MS = 1000;

/**
 * Stopwatch over running time; call stop() when done.
 * @return {{ elapsed: () => number, stop: () => void }}
 */
export function createAwakeClock() {
  let total = 0;
  let last = Date.now();
  const advance = () => {
    const now = Date.now();
    total += Math.min(Math.max(now - last, 0), MAX_STEP_MS);
    last = now;
    return total;
  };
  const timer = setInterval(advance, TICK_MS);
  return { elapsed: advance, stop: () => clearInterval(timer) };
}

/**
 * The promise, or a rejection once `ms` of running time pass first.
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} label Named in the error.
 * @return {Promise<T>}
 */
export function withAwakeTimeout(promise, ms, label) {
  const clock = createAwakeClock();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setInterval(() => {
      if (clock.elapsed() >= ms) reject(new Error(`${label} timeout (${ms}ms)`));
    }, TICK_MS);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearInterval(timer);
    clock.stop();
  });
}
