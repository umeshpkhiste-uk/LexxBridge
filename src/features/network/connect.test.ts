import { sendConnectionRequest } from "./api";

// They sent me a request while their profile still showed me "Connect".
const mockUpdates: unknown[] = [];
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    from: () => {
      const q = {
        delete: () => q,
        eq: () => q,
        or: () => q,
        select: () => q,
        then: (resolve: (v: unknown) => void) => resolve({ error: null }),
        insert: async () => ({ error: { code: "23505", message: "duplicate key" } }),
        maybeSingle: async () => ({ data: { id: "c1", requester_id: "them", addressee_id: "me", status: "pending" }, error: null }),
        update: (patch: unknown) => (mockUpdates.push(patch), { eq: async () => ({ error: null }) }),
      };
      return q;
    },
  },
}));

it("accepts their pending request instead of failing", async () => {
  await sendConnectionRequest("them");
  expect(mockUpdates).toEqual([{ status: "accepted" }]);
});
