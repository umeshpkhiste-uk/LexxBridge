import { searchAdvocates } from "./api";

jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    from: (table: string) => {
      if (table === "blocks") {
        // I blocked "b1"; "b2" blocked me.
        return { select: () => ({ or: async () => ({ data: [{ blocker_id: "me", blocked_id: "b1" }, { blocker_id: "b2", blocked_id: "me" }], error: null }) }) };
      }
      const result = { data: ["a", "b1", "b2"].map((id) => ({ id })), error: null };
      const q = { select: () => q, neq: () => q, limit: () => q, or: () => q, then: (r: (v: typeof result) => unknown) => r(result) };
      return q;
    },
  },
}));

it("leaves out people I blocked and people who blocked me", async () => {
  expect((await searchAdvocates("x")).map((p) => p.id)).toEqual(["a"]);
});
