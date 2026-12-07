import { submitFeedback } from "./api";

const mockMessage = "Too much feedback sent recently — please wait before sending more.";
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    functions: {
      invoke: async () => ({
        error: { message: "Edge Function returned a non-2xx status code", context: { json: async () => ({ error: mockMessage }) } },
      }),
    },
  },
}));

it("shows the server's rate-limit reason, not a generic error", async () => {
  await expect(submitFeedback("Great app")).rejects.toThrow(mockMessage);
});
