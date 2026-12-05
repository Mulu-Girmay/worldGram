import { describe, expect, it } from "vitest";
import chatReducer from "./chatSlice";
import { getUnreadCount, markChatRead } from "./chatThunk";

describe("chat unread counts", () => {
  it("clears the badge on read and ignores an older unread response", () => {
    let state = chatReducer(undefined, { type: "chat/test" });
    state = chatReducer(
      state,
      getUnreadCount.pending("unread-request", "chat-1"),
    );
    state = chatReducer(
      state,
      markChatRead.fulfilled(
        { chatId: "chat-1", userId: "user-1" },
        "read-request",
        "chat-1",
      ),
    );
    state = chatReducer(
      state,
      getUnreadCount.fulfilled(
        { chatId: "chat-1", count: 4 },
        "unread-request",
        "chat-1",
      ),
    );

    expect(state.unreadCountByChat["chat-1"]).toBe(0);
  });
});
