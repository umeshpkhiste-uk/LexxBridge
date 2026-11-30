import { createCircuitBreaker } from "./circuitBreaker";

describe("createCircuitBreaker", () => {
  let time = 0;
  const make = () => createCircuitBreaker({ threshold: 3, cooldownMs: 1000, now: () => time });
  beforeEach(() => {
    time = 0;
  });

  it("opens after the threshold of failures in a row", () => {
    const b = make();
    b.recordFailure();
    b.recordFailure();
    expect(b.canRequest()).toBe(true);
    b.recordFailure();
    expect(b.canRequest()).toBe(false);
  });

  it("a success resets the count", () => {
    const b = make();
    b.recordFailure();
    b.recordFailure();
    b.recordSuccess();
    b.recordFailure();
    expect(b.canRequest()).toBe(true);
  });

  it("lets one probe through after the cooldown; a failed probe reopens it", () => {
    const b = make();
    for (let i = 0; i < 3; i++) b.recordFailure();
    time = 999;
    expect(b.canRequest()).toBe(false);
    time = 1000;
    expect(b.canRequest()).toBe(true);
    b.recordFailure();
    expect(b.canRequest()).toBe(false);
  });

  it("a successful probe closes it", () => {
    const b = make();
    for (let i = 0; i < 3; i++) b.recordFailure();
    time = 1000;
    b.canRequest();
    b.recordSuccess();
    b.recordFailure();
    expect(b.canRequest()).toBe(true);
  });
});
