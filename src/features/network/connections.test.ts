import { listMyConnections } from "./api";

// 400 accepted connections; a profile lookup with more than 150 ids fails
// like an over-long URL would.
const mockIds = Array.from({ length: 400 }, (_, i) => `u${i}`);
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } }, error: null }) },
    rpc: async () => ({ data: [], error: null }),
    from: () => {
      const q = {
        select: () => q,
        or: () => q,
        order: async () => ({
          data: mockIds.map((id) => ({ id: `c-${id}`, status: "accepted", requester_id: "me", addressee_id: id })),
          error: null,
        }),
        in: async (_col: string, ids: string[]) =>
          ids.length > 150 ? { data: null, error: { message: "URI too long" } } : { data: ids.map((id) => ({ id, full_name: id, profile_photo_url: null })), error: null },
      };
      return q;
    },
  },
}));

it("lists every connection, even hundreds", async () => {
  expect(await listMyConnections()).toHaveLength(400);
});
