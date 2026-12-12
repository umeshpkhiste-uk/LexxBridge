import { isDataWrite, notifyDataChanged, subscribeDataChanged } from "./dataChanged";

const REST = "https://example.supabase.co/rest/v1";

describe("isDataWrite", () => {
  it("counts saves to practice and network tables", () => {
    expect(isDataWrite(`${REST}/hearings?id=eq.1`, "PATCH")).toBe(true);
    expect(isDataWrite(`${REST}/cases?id=eq.1`, "DELETE")).toBe(true);
    expect(isDataWrite(`${REST}/meetings`, "POST")).toBe(true);
  });

  it("ignores reads, chat traffic, read marks and read-only RPCs", () => {
    expect(isDataWrite(`${REST}/hearings?select=*`, "GET")).toBe(false);
    expect(isDataWrite(`${REST}/hearings`, undefined)).toBe(false);
    expect(isDataWrite(`${REST}/messages`, "POST")).toBe(false);
    expect(isDataWrite(`${REST}/notifications?id=eq.1`, "PATCH")).toBe(false);
    expect(isDataWrite(`${REST}/rpc/my_plan`, "POST")).toBe(false);
    expect(isDataWrite("https://example.supabase.co/storage/v1/object/docs/a.pdf", "POST")).toBe(false);
  });

  it("counts RPCs that save", () => {
    expect(isDataWrite(`${REST}/rpc/record_partial_payment`, "POST")).toBe(true);
  });
});

describe("notifyDataChanged", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("reloads once for a burst of writes, and stops after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeDataChanged(listener);
    notifyDataChanged();
    notifyDataChanged();
    jest.runAllTimers();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifyDataChanged();
    jest.runAllTimers();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
