import { sendMessage } from "./api";
import { queueMessage, retryMessage } from "./pendingMessages";
import type { ChatMessage } from "./ChatBubble";

jest.mock("expo-network", () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: jest.fn(),
}));
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuid}` }));
jest.mock("./api", () => ({ sendMessage: jest.fn() }));

const send = sendMessage as jest.Mock;

describe("pending message delivery", () => {
  // A send that reached the server but timed out must not be posted again on
  // retry: every attempt carries the same server id, which the server rejects
  // as a duplicate and sendMessage then treats as delivered.
  it("retries a failed message with the same server id", async () => {
    send.mockRejectedValueOnce(new Error("The request timed out")).mockResolvedValueOnce({ id: "uuid-1" });
    const temp = { id: "temp-1", content: "Hello", reply_to_id: null } as unknown as ChatMessage;

    await expect(queueMessage("c1", temp, null)).rejects.toThrow("timed out");
    await retryMessage("c1", "temp-1");

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][2].id).toBe("uuid-1");
    expect(send.mock.calls[1][2].id).toBe("uuid-1");
  });

  it("gives each new message its own server id", async () => {
    send.mockResolvedValue({ id: "x" });
    await queueMessage("c2", { id: "temp-2", content: "A", reply_to_id: null } as unknown as ChatMessage, null);
    await queueMessage("c2", { id: "temp-3", content: "B", reply_to_id: null } as unknown as ChatMessage, null);
    const ids = send.mock.calls.slice(-2).map((call) => call[2].id);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
