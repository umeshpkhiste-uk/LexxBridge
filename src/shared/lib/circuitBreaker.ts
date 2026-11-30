/** Stops calling a server that keeps failing. After `threshold` failures in a
 * row it "opens" for `cooldownMs`: calls fail at once instead of each
 * waiting out its own timeout. After the cooldown the next call goes
 * through as a probe; one success closes it again. */
export function createCircuitBreaker({ threshold, cooldownMs, now = Date.now }: { threshold: number; cooldownMs: number; now?: () => number }) {
  let failures = 0;
  let openedAt: number | null = null;

  return {
    /** false while open: the caller should fail fast. */
    canRequest(): boolean {
      if (openedAt === null) return true;
      if (now() - openedAt >= cooldownMs) {
        openedAt = null;
        failures = threshold - 1; // one more failure reopens it
        return true;
      }
      return false;
    },
    recordSuccess() {
      failures = 0;
      openedAt = null;
    },
    recordFailure() {
      failures += 1;
      if (failures >= threshold) openedAt = now();
    },
  };
}
