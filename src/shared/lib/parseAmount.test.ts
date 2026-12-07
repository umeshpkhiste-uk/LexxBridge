import { parseAmount } from "./format";

jest.mock("@/shared/i18n/instance", () => ({ dateLocale: () => "en-IN", t: (k: string) => k }));

it("reads amounts the way people type them", () => {
  expect(parseAmount("1,00,000")).toBe(100000);
  expect(parseAmount("₹ 5,000.50")).toBe(5000.5);
  expect(parseAmount("2500")).toBe(2500);
  expect(parseAmount("12abc")).toBeNaN();
});
