import { scheduleNextHearing } from "./api";

const mockCalls: { op: string; payload?: unknown }[] = [];
let mockExisting: { id: string }[] = [];
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        limit: async () => ({ data: mockExisting, error: null }),
        update: (payload: unknown) => (mockCalls.push({ op: "update", payload }), { eq: async () => ({ error: null }) }),
        insert: (payload: unknown) => (mockCalls.push({ op: "insert", payload }), { select: () => ({ single: async () => ({ data: {}, error: null }) }) }),
      };
      return q;
    },
  },
}));

beforeEach(() => {
  mockCalls.length = 0;
});

const at = new Date("2027-01-20T10:00:00Z");

it("moves the next hearing already scheduled for the old date", async () => {
  mockExisting = [{ id: "h2" }];
  await scheduleNextHearing({ caseId: "c", at, previousAt: "2027-01-10T10:00:00Z" });
  expect(mockCalls.map((c) => c.op)).toEqual(["update"]);
});

it("schedules one when there was no next date", async () => {
  mockExisting = [];
  await scheduleNextHearing({ caseId: "c", at, previousAt: null });
  expect(mockCalls.map((c) => c.op)).toEqual(["insert"]);
});
