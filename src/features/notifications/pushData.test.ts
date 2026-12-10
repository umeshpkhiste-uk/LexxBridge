import { pushData } from "./pushData";

const n = (data: Record<string, unknown> | null, raw?: Record<string, string>) => ({
  request: { content: { data }, trigger: raw ? { remoteMessage: { data: raw } } : undefined },
});

describe("pushData", () => {
  it("uses content.data when present", () => {
    expect(pushData(n({ conversation_id: "c1", type: "new_message" }))).toEqual({ conversation_id: "c1", type: "new_message" });
  });
  it("falls back to the JSON body of the raw Firebase message", () => {
    expect(pushData(n({}, { body: JSON.stringify({ conversation_id: "c1", type: "new_message" }) }))).toEqual({ conversation_id: "c1", type: "new_message" });
  });
  it("falls back to raw fields when body isn't JSON", () => {
    expect(pushData(n(null, { body: "Sent you a message", conversation_id: "c1", type: "new_message" })).conversation_id).toBe("c1");
  });
  it("returns an empty object when there is nothing", () => {
    expect(pushData(n(null))).toEqual({});
  });
});
