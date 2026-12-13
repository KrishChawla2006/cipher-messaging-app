import { describe, expect, it } from "vitest";
import { createDemoData } from "@/mocks/cipher";
import {
  filterConversations,
  makeMessage,
  mockService,
  removeExpiredMessages,
} from "@/services/cipher";

describe("Cipher local demo rules", () => {
  it("does not send empty or whitespace-only messages", () => {
    expect(makeMessage("c0", "   \n")).toBeNull();
  });

  it("retains reply reference and begins with sending status", () => {
    expect(makeMessage("c0", " Hello ", "me", "c0-m1")).toMatchObject({
      content: "Hello",
      replyTo: "c0-m1",
      status: "sending",
      senderId: "me",
    });
  });

  it("removes expired messages from the active client state while retaining live and deleted messages", () => {
    const now = Date.parse("2026-12-13T10:00:00.000Z");
    const messages = [
      { id: "expired", expiresAt: new Date(now).toISOString(), isDeleted: false },
      { id: "live", expiresAt: new Date(now + 1000).toISOString(), isDeleted: false },
      { id: "deleted", expiresAt: new Date(now - 1000).toISOString(), isDeleted: true },
      { id: "no-expiry", isDeleted: false },
    ] as Parameters<typeof removeExpiredMessages>[0];

    expect(removeExpiredMessages(messages, now).map((message) => message.id)).toEqual([
      "live",
      "deleted",
      "no-expiry",
    ]);
  });

  it("Unread contains only unread conversations", () => {
    const data = createDemoData();
    const results = filterConversations(data.conversations, "", "Unread");
    expect(results.length).toBe(4);
    expect(results.every((c) => c.unreadCount > 0)).toBe(true);
  });

  it("Groups contains the two seeded groups", () => {
    expect(
      filterConversations(createDemoData().conversations, "", "Groups").map((c) => c.name),
    ).toEqual(["Project Team", "College Friends"]);
  });

  it("keeps archived conversations out of the main list", () => {
    const data = createDemoData();
    data.conversations[0]!.archived = true;
    expect(filterConversations(data.conversations, "", "All").some((c) => c.id === "c0")).toBe(
      false,
    );
    expect(filterConversations(data.conversations, "", "All", true).map((c) => c.id)).toEqual([
      "c0",
    ]);
  });

  it("validates mock sign-in without connecting to a server", async () => {
    await expect(mockService.login("jamie", "123")).rejects.toThrow();
    await expect(mockService.login("jamie", "123456")).resolves.toMatchObject({
      username: "jamie",
    });
  });

  it("seeds eight contacts, six direct chats, two groups, and 40–50 messages", () => {
    const data = createDemoData();
    expect(data.contacts).toHaveLength(8);
    expect(data.conversations.filter((c) => c.type === "direct")).toHaveLength(6);
    expect(data.conversations.filter((c) => c.type === "group")).toHaveLength(2);
    expect(data.messages.length).toBeGreaterThanOrEqual(40);
    expect(data.messages.length).toBeLessThanOrEqual(50);
  });
});
