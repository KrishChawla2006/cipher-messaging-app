import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createDemoData } from "@/mocks/cipher";
import type { Conversation, DemoData, Message, User } from "@/types/cipher";
import {
  cipherService,
  clearTokens,
  getAccessToken,
  isDemoModeEnabled,
  liveSocket,
  onAuthFailure,
  removeExpiredMessages,
  setDemoModeEnabled,
  type SocketStatus,
} from "@/services/cipher";

export interface Preferences {
  theme: string;
  readReceipts: boolean;
  typing: boolean;
  online: boolean;
  notifications: boolean;
  sound: boolean;
  enterSends: boolean;
  media: boolean;
}

const PREFS_STORAGE_KEY = "cipher_ui_prefs";

const defaults: Preferences = {
  theme: "light",
  readReceipts: true,
  typing: true,
  online: true,
  notifications: true,
  sound: true,
  enterSends: true,
  media: true,
};

function loadLocalPrefs(): Preferences {
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<Preferences>) };
  } catch {
    return defaults;
  }
}

export interface TypingUser {
  userId: string;
  name: string;
}

const emptyData: DemoData = {
  user: {
    id: "",
    name: "",
    username: "",
    phone: "",
    color: "blue",
    online: false,
    bio: "",
  },
  contacts: [],
  conversations: [],
  messages: [],
};

const CipherContext = createContext<{
  data: DemoData;
  setData: Dispatch<SetStateAction<DemoData>>;
  prefs: Preferences;
  setPrefs: Dispatch<SetStateAction<Preferences>>;
  session: "demo" | "api";
  authReady: boolean;
  wsStatus: SocketStatus;
  typingByConversation: Record<string, TypingUser[]>;
  hydrateFromApi: () => Promise<void>;
  enterDemoMode: () => void;
  signOut: () => Promise<void>;
} | null>(null);

export function CipherProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DemoData>(createDemoData);
  const [prefs, setPrefs] = useState<Preferences>(defaults);
  const [session, setSession] = useState<"demo" | "api">("demo");
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [wsStatus, setWsStatus] = useState<SocketStatus>("disconnected");
  const [typingByConversation, setTypingByConversation] = useState<Record<string, TypingUser[]>>({});
  const typingTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    setPrefs(loadLocalPrefs());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !authReady) return;
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }, [prefs, authReady]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () =>
      document.documentElement.classList.toggle(
        "dark",
        prefs.theme === "dark" || (prefs.theme === "system" && media.matches),
      );
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [prefs.theme]);

  const hydrateFromApi = useCallback(async () => {
    const [user, contacts, conversations, backendPrefs] = await Promise.all([
      cipherService.me(),
      cipherService.fetchContacts(),
      cipherService.fetchConversations(),
      cipherService.getPreferences().catch(() => null),
    ]);
    const messages = (
      await Promise.all(conversations.map((conversation) => cipherService.fetchMessages(conversation.id)))
    ).flat();
    setData({ user, contacts, conversations, messages });
    if (backendPrefs) {
      setPrefs((current) => ({
        ...current,
        theme: backendPrefs.theme,
        notifications: backendPrefs.notificationsEnabled,
        readReceipts: backendPrefs.readReceiptsEnabled,
      }));
    }
    setDemoModeEnabled(false);
    setSession("api");
    setAuthReady(true);
    liveSocket.connect();
  }, []);

  const enterDemoMode = useCallback(() => {
    liveSocket.disconnect();
    clearTokens();
    setDemoModeEnabled(true);
    setData(createDemoData());
    setSession("demo");
    setAuthReady(true);
  }, []);

  const signOut = useCallback(async () => {
    liveSocket.disconnect();
    await cipherService.logout().catch(() => {
      clearTokens();
    });
    setDemoModeEnabled(false);
    setData(emptyData);
    setTypingByConversation({});
    setSession("demo");
    setAuthReady(true);
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      if (isDemoModeEnabled()) {
        setData(createDemoData());
      }
      setAuthReady(true);
      return;
    }
    void hydrateFromApi()
      .catch(() => {
        clearTokens();
        setSession("demo");
        setData(isDemoModeEnabled() ? createDemoData() : emptyData);
      })
      .finally(() => {
        setAuthReady(true);
      });
    return () => liveSocket.disconnect();
  }, [hydrateFromApi]);

  useEffect(() => {
    return onAuthFailure(() => {
      liveSocket.disconnect();
      setSession("demo");
      setData(emptyData);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    return liveSocket.subscribeStatus(setWsStatus);
  }, []);

  useEffect(() => {
    const timers = typingTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setData((current) => {
        const messages = removeExpiredMessages(current.messages);
        return messages.length === current.messages.length ? current : { ...current, messages };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return liveSocket.subscribe((event) => {
      if (event.type === "message.new") {
        const message = event.payload as Message;
        if (!message?.id) return;
        setTypingByConversation((current) => {
          const existing = current[message.conversationId];
          if (!existing) return current;
          const filtered = existing.filter((u) => u.userId !== message.senderId);
          return filtered.length === existing.length
            ? current
            : { ...current, [message.conversationId]: filtered };
        });
        setData((current) => {
          if (current.messages.some((item) => item.id === message.id)) {
            return {
              ...current,
              messages: current.messages.map((item) =>
                item.id === message.id ? { ...message, senderId: item.senderId } : item,
              ),
            };
          }
          const preview = message.attachment && !message.content
            ? `Attachment: ${message.attachment.name}`
            : message.content;
          return {
            ...current,
            messages: [...current.messages, message],
            conversations: current.conversations.map((conversation) =>
              conversation.id === message.conversationId
                ? {
                    ...conversation,
                    lastMessage:
                      message.senderId === current.user.id ? `You: ${preview}` : preview,
                    updatedAt: message.createdAt,
                  }
                : conversation,
            ),
          };
        });
      }
      if (event.type === "message.updated" || event.type === "message.status") {
        const message = event.payload as Message;
        if (!message?.id) return;
        setData((current) => ({
          ...current,
          messages: current.messages.map((item) => (item.id === message.id ? message : item)),
        }));
      }
      if (event.type === "conversation.updated" || event.type === "conversation.created") {
        const conversation = event.payload as Conversation;
        if (!conversation?.id) return;
        setData((current) => {
          const exists = current.conversations.some((item) => item.id === conversation.id);
          return {
            ...current,
            conversations: exists
              ? current.conversations.map((item) => (item.id === conversation.id ? conversation : item))
              : [conversation, ...current.conversations],
          };
        });
      }
      if (event.type === "presence.online" || event.type === "presence.offline") {
        const userPayload = event.payload as User;
        if (!userPayload?.id) return;
        const isOnline = event.type === "presence.online";
        setData((current) => ({
          ...current,
          contacts: current.contacts.map((contact) =>
            contact.id === userPayload.id
              ? { ...contact, online: isOnline, lastSeen: userPayload.lastSeen ?? contact.lastSeen ?? null }
              : contact,
          ),
          conversations: current.conversations.map((conversation) => ({
            ...conversation,
            ...(conversation.participants
              ? {
                  participants: conversation.participants.map((participant) =>
                    participant.id === userPayload.id
                      ? {
                          ...participant,
                          online: isOnline,
                          lastSeen: userPayload.lastSeen ?? participant.lastSeen ?? null,
                        }
                      : participant,
                  ),
                }
              : {}),
          })),
        }));
      }
      if (event.type === "typing.start" && event.conversationId) {
        const convId = event.conversationId;
        const info = event.payload as TypingUser;
        if (!info?.userId) return;
        setTypingByConversation((current) => {
          const list = current[convId] ?? [];
          if (list.some((item) => item.userId === info.userId)) return current;
          return { ...current, [convId]: [...list, info] };
        });
        const timerKey = `${convId}:${info.userId}`;
        if (typingTimersRef.current[timerKey]) {
          window.clearTimeout(typingTimersRef.current[timerKey]);
        }
        typingTimersRef.current[timerKey] = window.setTimeout(() => {
          setTypingByConversation((current) => {
            const list = current[convId] ?? [];
            return { ...current, [convId]: list.filter((item) => item.userId !== info.userId) };
          });
        }, 4500);
      }
      if (event.type === "typing.stop" && event.conversationId) {
        const convId = event.conversationId;
        const info = event.payload as TypingUser;
        if (!info?.userId) return;
        setTypingByConversation((current) => {
          const list = current[convId] ?? [];
          return { ...current, [convId]: list.filter((item) => item.userId !== info.userId) };
        });
      }
    });
  }, []);

  return (
    <CipherContext.Provider
      value={{
        data,
        setData,
        prefs,
        setPrefs,
        session,
        authReady,
        wsStatus,
        typingByConversation,
        hydrateFromApi,
        enterDemoMode,
        signOut,
      }}
    >
      {children}
    </CipherContext.Provider>
  );
}

export function useCipher() {
  const value = useContext(CipherContext);
  if (!value) throw new Error("CipherProvider required");
  return value;
}
