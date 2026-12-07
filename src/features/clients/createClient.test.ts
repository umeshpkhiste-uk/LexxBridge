import { createClientRecord } from "./api";

// The first save landed but its reply was lost; the resend is refused by the
// free plan's limit (it fires before the duplicate-id check).
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    rpc: async () => ({ error: null }),
    from: () => {
      const q = {
        insert: () => q,
        select: () => q,
        eq: () => q,
        single: async () => ({ data: null, error: { message: "FREE_PLAN_CLIENT_LIMIT: The free plan allows up to 5 clients." } }),
        maybeSingle: async () => ({ data: { id: "fixed-id", full_name: "Asha" }, error: null }),
      };
      return q;
    },
  },
}));

it("returns the client an earlier attempt already saved", async () => {
  const client = await createClientRecord({ id: "fixed-id", fullName: "Asha", clientType: "individual" });
  expect(client.id).toBe("fixed-id");
});
