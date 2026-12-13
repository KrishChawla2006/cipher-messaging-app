import { createDemoData } from "@/mocks/cipher";
import type {
  Attachment,
  BackendPreferences,
  Contact,
  Conversation,
  Message,
  User,
} from "@/types/cipher";

export const apiConfig = {
  baseUrl: import.meta.env["VITE_API_URL"] ?? "http://localhost:8000/api/v1",
  wsUrl: import.meta.env["VITE_WS_URL"] ?? "ws://localhost:8000/ws",
};

const ACCESS_KEY = "cipher_access_token";
const REFRESH_KEY = "cipher_refresh_token";
const DEMO_FLAG_KEY = "cipher_demo_mode";

export function getAccessToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function isDemoModeEnabled() {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(DEMO_FLAG_KEY) === "1";
}

export function setDemoModeEnabled(enabled: boolean) {
  if (typeof window === "undefined") return;
  if (enabled) localStorage.setItem(DEMO_FLAG_KEY, "1");
  else localStorage.removeItem(DEMO_FLAG_KEY);
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

function saveTokens(access: string, refresh: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
  localStorage.removeItem(DEMO_FLAG_KEY);
}

let refreshPromise: Promise<string | null> | null = null;
const authFailureListeners = new Set<() => void>();

export function onAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

function notifyAuthFailure() {
  clearTokens();
  authFailureListeners.forEach((listener) => listener());
}

async function tryRefreshToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${apiConfig.baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as TokenResponse;
        saveTokens(data.accessToken, data.refreshToken);
        return data.accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(path: string, init: RequestInit = {}, canRetry = true): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!headers.has("Content-Type") && init.body && !isFormData) {
    headers.set("Content-Type", "application/json");
  }
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${apiConfig.baseUrl}${path}`, { ...init, headers });

  if (
    response.status === 401 &&
    canRetry &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh")
  ) {
    const newToken = await tryRefreshToken();
    if (newToken) {
      return request<T>(path, init, false);
    }
    notifyAuthFailure();
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface CipherService {
  login(username: string, password: string): Promise<User>;
  register(
    user: Pick<User, "name" | "username" | "phone"> & { color?: string; email?: string },
    password: string,
  ): Promise<User>;
  verify(code: string): Promise<void>;
  logout(): Promise<void>;
  me(): Promise<User>;
  updateProfile(patch: Partial<User>): Promise<User>;
  getPreferences(): Promise<BackendPreferences>;
  updatePreferences(patch: Partial<BackendPreferences>): Promise<BackendPreferences>;
  searchUsers(query: string): Promise<User[]>;
  fetchConversations(): Promise<Conversation[]>;
  fetchMessages(conversationId: string): Promise<Message[]>;
  fetchContacts(): Promise<Contact[]>;
  sendMessage(message: Message, expiresInSeconds?: number): Promise<Message>;
  uploadFile(file: File, conversationId?: string): Promise<Attachment>;
  fetchUploadBlobUrl(url: string): Promise<string>;
  addContact(contact: { name?: string; username?: string; userId?: string }): Promise<Contact>;
  removeContact(contactId: string): Promise<void>;
  createGroup(group: Conversation): Promise<Conversation>;
  updateGroup(group: Conversation): Promise<Conversation>;
  addGroupMember(groupId: string, userId: string): Promise<Conversation>;
  removeGroupMember(groupId: string, userId: string): Promise<Conversation>;
  startDirect(userId: string): Promise<Conversation>;
  patchConversation(
    id: string,
    patch: { muted?: boolean; archived?: boolean; unreadCount?: number },
  ): Promise<Conversation>;
  markRead(id: string): Promise<Conversation>;
  leaveConversation(id: string): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  clearMessages(conversationId: string): Promise<void>;
  react(messageId: string, emoji?: string): Promise<Message>;
}

type TokenResponse = {
  accessToken: string;
  refreshToken: string;
  user: User;
};

export const apiService: CipherService = {
  async login(username, password) {
    const data = await request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    saveTokens(data.accessToken, data.refreshToken);
    return data.user;
  },
  async register(user, password) {
    const data = await request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ ...user, password }),
    });
    saveTokens(data.accessToken, data.refreshToken);
    return data.user;
  },
  async verify(code) {
    await request("/auth/verify", { method: "POST", body: JSON.stringify({ code }) });
  },
  async logout() {
    try {
      if (getAccessToken()) {
        await request("/auth/logout", { method: "POST" }, false);
      }
    } finally {
      clearTokens();
    }
  },
  async me() {
    return request<User>("/users/me");
  },
  async updateProfile(patch) {
    return request<User>("/users/me", { method: "PATCH", body: JSON.stringify(patch) });
  },
  async getPreferences() {
    return request<BackendPreferences>("/users/me/preferences");
  },
  async updatePreferences(patch) {
    return request<BackendPreferences>("/users/me/preferences", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
  async searchUsers(query) {
    return request<User[]>(`/users/search?q=${encodeURIComponent(query)}`);
  },
  async fetchConversations() {
    return request<Conversation[]>("/conversations");
  },
  async fetchMessages(id) {
    return request<Message[]>(`/conversations/${id}/messages`);
  },
  async fetchContacts() {
    return request<Contact[]>("/contacts");
  },
  async sendMessage(message, expiresInSeconds) {
    return request<Message>(`/conversations/${message.conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({
        id: message.id,
        content: message.content,
        messageType: message.messageType,
        replyTo: message.replyTo ?? null,
        attachment: message.attachment ?? null,
        ...(expiresInSeconds ? { expiresInSeconds } : {}),
      }),
    });
  },
  async uploadFile(file, conversationId) {
    const formData = new FormData();
    formData.append("file", file);
    const query = conversationId ? `?conversation_id=${encodeURIComponent(conversationId)}` : "";
    return request<Attachment>(`/uploads${query}`, {
      method: "POST",
      body: formData,
    });
  },
  async fetchUploadBlobUrl(url) {
    const token = getAccessToken();
    const resolved = url.startsWith("http")
      ? url
      : `${apiConfig.baseUrl.replace(/\/api\/v1\/?$/, "")}${url}`;
    const res = await fetch(resolved, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Unable to fetch attachment (${res.status})`);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  async addContact(contact) {
    return request<Contact>("/contacts", {
      method: "POST",
      body: JSON.stringify({
        ...(contact.name ? { name: contact.name } : {}),
        ...(contact.username ? { username: contact.username } : {}),
        ...(contact.userId ? { userId: contact.userId } : {}),
      }),
    });
  },
  async removeContact(contactId) {
    await request(`/contacts/${contactId}`, { method: "DELETE" });
  },
  async createGroup(group) {
    return request<Conversation>("/groups", {
      method: "POST",
      body: JSON.stringify({
        name: group.name,
        color: group.color,
        memberIds: group.members.map((m) => m.userId).filter((id) => id !== "me"),
      }),
    });
  },
  async updateGroup(group) {
    return request<Conversation>(`/groups/${group.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: group.name,
        color: group.color,
        memberIds: group.members.map((m) => m.userId),
      }),
    });
  },
  async addGroupMember(groupId, userId) {
    return request<Conversation>(`/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
  },
  async removeGroupMember(groupId, userId) {
    return request<Conversation>(`/groups/${groupId}/members/${userId}`, {
      method: "DELETE",
    });
  },
  async startDirect(userId) {
    return request<Conversation>("/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
  },
  async patchConversation(id, patch) {
    return request<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
  async markRead(id) {
    return request<Conversation>(`/conversations/${id}/read`, { method: "POST" });
  },
  async leaveConversation(id) {
    await request(`/conversations/${id}`, { method: "DELETE" });
  },
  async deleteMessage(id) {
    await request(`/messages/${id}`, { method: "DELETE" });
  },
  async clearMessages(conversationId) {
    await request(`/conversations/${conversationId}/messages`, { method: "DELETE" });
  },
  async react(messageId, emoji = "❤️") {
    return request<Message>(`/messages/${messageId}/reactions`, {
      method: "POST",
      body: JSON.stringify({ emoji }),
    });
  },
};

export const mockService: CipherService = {
  async login(username, password) {
    if (!username.trim() || password.length < 6)
      throw new Error("Enter a username and a password with at least 6 characters.");
    return { ...createDemoData().user, username };
  },
  async register(user, password) {
    if (password.length < 8) throw new Error("Use at least 8 characters.");
    return { ...createDemoData().user, ...user };
  },
  async verify() {},
  async logout() {},
  async me() {
    return createDemoData().user;
  },
  async updateProfile(patch) {
    return { ...createDemoData().user, ...patch };
  },
  async getPreferences() {
    return { theme: "light", notificationsEnabled: true, readReceiptsEnabled: true };
  },
  async updatePreferences(patch) {
    return { theme: "light", notificationsEnabled: true, readReceiptsEnabled: true, ...patch };
  },
  async searchUsers() {
    return [];
  },
  async fetchConversations() {
    return createDemoData().conversations;
  },
  async fetchMessages(id) {
    return createDemoData().messages.filter((m) => m.conversationId === id);
  },
  async fetchContacts() {
    return createDemoData().contacts;
  },
  async sendMessage(message) {
    return { ...message, status: "sent" };
  },
  async uploadFile(file) {
    return {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      size: file.size,
      url: null,
    };
  },
  async fetchUploadBlobUrl() {
    return "";
  },
  async addContact(contact) {
    return {
      id: contact.userId ?? crypto.randomUUID(),
      name: contact.name ?? contact.username ?? "New Contact",
      username: contact.username ?? "new.contact",
      phone: "",
      color: "mint",
      online: false,
      bio: "New to your circle.",
    };
  },
  async removeContact() {},
  async createGroup(group) {
    return group;
  },
  async updateGroup(group) {
    return group;
  },
  async addGroupMember() {
    throw new Error("Offline demo");
  },
  async removeGroupMember() {
    throw new Error("Offline demo");
  },
  async startDirect() {
    throw new Error("Offline demo");
  },
  async patchConversation(id, patch) {
    return { ...createDemoData().conversations[0]!, id, ...patch };
  },
  async markRead(id) {
    return { ...createDemoData().conversations[0]!, id, unreadCount: 0 };
  },
  async leaveConversation() {},
  async deleteMessage() {},
  async clearMessages() {},
  async react(messageId) {
    const message = createDemoData().messages.find((m) => m.id === messageId);
    if (!message) throw new Error("Message not found");
    return message;
  },
};

export const cipherService: CipherService = apiService;

export type SocketStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

export interface SocketEnvelope {
  type: string;
  conversationId?: string | null;
  payload: unknown;
  timestamp?: string;
}

export interface WebSocketService {
  connect(): void;
  disconnect(): void;
  send(type: string, conversationId?: string, data?: unknown): void;
  subscribe(listener: (event: SocketEnvelope) => void): () => void;
  subscribeStatus(listener: (status: SocketStatus) => void): () => void;
}

export function createLiveSocket(): WebSocketService {
  let socket: WebSocket | null = null;
  let intentionalClose = false;
  let reconnectTimer: number | null = null;
  let retryAttempt = 0;
  let status: SocketStatus = "disconnected";
  const listeners = new Set<(event: SocketEnvelope) => void>();
  const statusListeners = new Set<(next: SocketStatus) => void>();

  function setStatus(next: SocketStatus) {
    status = next;
    statusListeners.forEach((listener) => listener(next));
  }

  function clearTimer() {
    if (reconnectTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    if (intentionalClose || typeof window === "undefined") return;
    if (!getAccessToken()) {
      setStatus("disconnected");
      return;
    }
    clearTimer();
    const delay = Math.min(1000 * 2 ** retryAttempt, 10000);
    retryAttempt += 1;
    setStatus("reconnecting");
    reconnectTimer = window.setTimeout(() => {
      openSocket();
    }, delay);
  }

  function openSocket() {
    const token = getAccessToken();
    if (!token || socket) return;
    intentionalClose = false;
    setStatus(retryAttempt > 0 ? "reconnecting" : "connecting");
    const ws = new WebSocket(`${apiConfig.wsUrl}?token=${encodeURIComponent(token)}`);
    socket = ws;

    ws.onopen = () => {
      retryAttempt = 0;
      setStatus("connected");
    };

    ws.onmessage = (event) => {
      try {
        const raw = JSON.parse(event.data) as {
          type: string;
          conversation_id?: string | null;
          conversationId?: string | null;
          data?: unknown;
          payload?: unknown;
          timestamp?: string;
        };
        const normalized: SocketEnvelope = {
          type: raw.type,
          conversationId: raw.conversation_id ?? raw.conversationId ?? null,
          payload: raw.data ?? raw.payload ?? {},
          ...(raw.timestamp ? { timestamp: raw.timestamp } : {}),
        };
        listeners.forEach((listener) => listener(normalized));
      } catch {
        /* ignore malformed frame */
      }
    };

    ws.onclose = (ev) => {
      if (socket === ws) socket = null;
      if (ev.code === 4401) {
        intentionalClose = true;
        setStatus("disconnected");
        return;
      }
      if (!intentionalClose) {
        scheduleReconnect();
      } else {
        setStatus("disconnected");
      }
    };
  }

  return {
    connect() {
      intentionalClose = false;
      clearTimer();
      openSocket();
    },
    disconnect() {
      intentionalClose = true;
      clearTimer();
      retryAttempt = 0;
      socket?.close();
      socket = null;
      setStatus("disconnected");
    },
    send(type, conversationId, data) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      socket.send(
        JSON.stringify({
          type,
          ...(conversationId ? { conversation_id: conversationId } : {}),
          ...(data !== undefined ? { data } : {}),
        }),
      );
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeStatus(listener) {
      statusListeners.add(listener);
      listener(status);
      return () => statusListeners.delete(listener);
    },
  };
}

export const liveSocket = createLiveSocket();

export function makeMessage(
  conversationId: string,
  content: string,
  senderId = "me",
  replyTo?: string,
): Message | null {
  if (!content.trim()) return null;
  return {
    id: crypto.randomUUID(),
    conversationId,
    senderId,
    content: content.trim(),
    messageType: "text",
    createdAt: new Date().toISOString(),
    status: "sending",
    reactions: [],
    ...(replyTo ? { replyTo } : {}),
  };
}

export function removeExpiredMessages(messages: Message[], now = Date.now()): Message[] {
  return messages.filter((message) => {
    if (!message.expiresAt || message.isDeleted) return true;
    const expiresAt = Date.parse(message.expiresAt);
    return !Number.isFinite(expiresAt) || expiresAt > now;
  });
}

export function filterConversations(
  conversations: Conversation[],
  query: string,
  filter: string,
  archived = false,
) {
  return conversations
    .filter(
      (c) =>
        c.archived === archived &&
        c.name.toLowerCase().includes(query.toLowerCase()) &&
        (filter !== "Unread" || c.unreadCount > 0) &&
        (filter !== "Groups" || c.type === "group"),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
