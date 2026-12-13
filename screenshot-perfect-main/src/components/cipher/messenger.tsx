import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Search,
  SquarePen,
  Phone,
  Video,
  Info,
  MoreHorizontal,
  Paperclip,
  Smile,
  Send,
  Check,
  CheckCheck,
  LockKeyhole,
  ArrowLeft,
  X,
  Reply,
  Copy,
  Trash2,
  BellOff,
  Archive,
  UsersRound,
  Plus,
  ChevronRight,
  FileText,
  Download,
  Timer,
  AlertCircle,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { toast } from "sonner";
import { useCipher } from "@/contexts/cipher";
import {
  apiService,
  filterConversations,
  liveSocket,
  makeMessage,
  mockService,
} from "@/services/cipher";
import type { Attachment, Conversation, Message, User } from "@/types/cipher";
import { AppLayout, SidebarHeading } from "./layout";
import { Avatar, CipherMark, IconButton, Modal, timeLabel } from "./shared";
import { GroupDialog } from "./group-dialog";

interface MessengerProps {
  selectedId?: string | undefined;
  query: string;
  filter: string;
  archived: boolean;
  group: boolean;
  update: (patch: {
    chat?: string;
    q?: string;
    filter?: string;
    archived?: boolean;
    group?: boolean;
  }) => void;
}

const EXPIRY_OPTIONS = [
  { label: "Off", seconds: undefined },
  { label: "30s", seconds: 30 },
  { label: "5m", seconds: 300 },
  { label: "1h", seconds: 3600 },
  { label: "24h", seconds: 86400 },
] as const;

export function Messenger({ selectedId, query, filter, archived, group, update }: MessengerProps) {
  const { data, setData, prefs, session, wsStatus, typingByConversation } = useCipher();
  const service = session === "api" ? apiService : mockService;
  const currentUserId = data.user.id || "me";

  const [newChat, setNewChat] = useState(false);
  const [details, setDetails] = useState(false);
  const [messageSearch, setMessageSearch] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<Message | null>(null);
  const [emoji, setEmoji] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [demoTyping, setDemoTyping] = useState(false);
  const [addMembers, setAddMembers] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [expiresInSeconds, setExpiresInSeconds] = useState<number | undefined>(undefined);
  const [editingGroupName, setEditingGroupName] = useState<string | null>(null);
  const [unreadMarkers] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.conversations
        .filter((c) => c.unreadCount > 0)
        .map((c) => [
          c.id,
          data.messages
            .filter((m) => m.conversationId === c.id && m.senderId !== (data.user.id || "me"))
            .slice(-c.unreadCount)[0]?.id ?? "",
        ]),
    ),
  );

  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingSentAtRef = useRef<number>(0);
  const typingStopTimerRef = useRef<number | null>(null);

  const chat = data.conversations.find((c) => c.id === selectedId);

  function resolveUser(userId: string): User | undefined {
    if (userId === currentUserId) return data.user;
    return (
      chat?.participants?.find((p) => p.id === userId) ??
      data.contacts.find((c) => c.id === userId)
    );
  }

  function resolveConversationPartner(conv: Conversation): User | undefined {
    const partnerMember = conv.members.find((m) => m.userId !== currentUserId);
    if (!partnerMember) return undefined;
    return (
      conv.participants?.find((p) => p.id === partnerMember.userId) ??
      data.contacts.find((c) => c.id === partnerMember.userId)
    );
  }

  const contact = chat?.type === "direct" ? resolveConversationPartner(chat) : undefined;
  const activeTyping = chat ? (typingByConversation[chat.id] ?? []) : [];
  const messages = data.messages.filter((m) => m.conversationId === selectedId);
  const visibleMessages = messages.filter((m) =>
    m.content.toLowerCase().includes(searchText.toLowerCase()),
  );
  const conversations = filterConversations(data.conversations, query, filter, archived);

  const isCurrentUserAdmin =
    chat?.type === "group" &&
    chat.members.some((m) => m.userId === currentUserId && m.role === "Admin");

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setNewChat(true);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [selectedId, messages.length, demoTyping, activeTyping.length]);

  useEffect(() => {
    setDraft("");
    setReply(null);
    setDetails(false);
    setSearchText("");
    setMessageSearch(false);
    setEditingGroupName(null);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || !chat) return;
    const hasUnreadMessages =
      chat.unreadCount > 0 ||
      messages.some((m) => m.senderId !== currentUserId && m.status !== "read" && !m.isDeleted);
    if (!hasUnreadMessages) return;

    setData((d) => ({
      ...d,
      conversations: d.conversations.map((c) =>
        c.id === selectedId ? { ...c, unreadCount: 0 } : c,
      ),
    }));
    if (session === "api") {
      void service.markRead(selectedId).catch(() => {
        /* ignore transient read sync error */
      });
    }
  }, [selectedId, chat, messages.length, currentUserId, session, service, setData]);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
      }
    };
  }, []);

  function changeChat(patch: Partial<Conversation>) {
    if (!chat) return;
    setData((d) => ({
      ...d,
      conversations: d.conversations.map((c) => (c.id === chat.id ? { ...c, ...patch } : c)),
    }));
    if (session === "api") {
      const apiPatch: { muted?: boolean; archived?: boolean; unreadCount?: number } = {};
      if (patch.muted !== undefined) apiPatch.muted = patch.muted;
      if (patch.archived !== undefined) apiPatch.archived = patch.archived;
      if (patch.unreadCount !== undefined) apiPatch.unreadCount = patch.unreadCount;
      if (Object.keys(apiPatch).length > 0) {
        void service.patchConversation(chat.id, apiPatch).catch(() => {
          toast.error("Could not update conversation");
        });
      }
    }
  }

  function select(id: string) {
    update({ chat: id });
    setNewChat(false);
  }

  async function startContact(id: string) {
    if (session === "api") {
      try {
        const conversation = await service.startDirect(id);
        setData((d) => ({
          ...d,
          conversations: d.conversations.some((c) => c.id === conversation.id)
            ? d.conversations.map((c) => (c.id === conversation.id ? conversation : c))
            : [conversation, ...d.conversations],
        }));
        select(conversation.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not start conversation");
      }
      return;
    }
    const existing = data.conversations.find(
      (c) => c.type === "direct" && c.members.some((m) => m.userId === id),
    );
    if (existing) {
      select(existing.id);
      return;
    }
    const c = data.contacts.find((u) => u.id === id);
    if (!c) return;
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      type: "direct",
      name: c.name,
      color: c.color,
      members: [
        { userId: currentUserId, role: "Member" },
        { userId: id, role: "Member" },
      ],
      lastMessage: "Start a conversation",
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      muted: false,
      archived: false,
    };
    setData((d) => ({ ...d, conversations: [conversation, ...d.conversations] }));
    select(conversation.id);
  }

  function handleDraftChange(nextValue: string) {
    setDraft(nextValue);
    if (session !== "api" || !chat || !prefs.typing) return;
    const now = Date.now();
    if (nextValue.trim() && now - typingSentAtRef.current > 1500) {
      typingSentAtRef.current = now;
      liveSocket.send("typing.start", chat.id);
    }
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    if (!nextValue.trim()) {
      liveSocket.send("typing.stop", chat.id);
      return;
    }
    typingStopTimerRef.current = window.setTimeout(() => {
      liveSocket.send("typing.stop", chat.id);
    }, 2500);
  }

  async function send(attachmentFile?: File) {
    if (!chat) return;
    let uploadedAttachment: Attachment | undefined;

    if (attachmentFile) {
      if (session === "api") {
        setUploadingFile(true);
        try {
          uploadedAttachment = await service.uploadFile(attachmentFile, chat.id);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "File upload failed");
          setUploadingFile(false);
          return;
        } finally {
          setUploadingFile(false);
        }
      } else {
        uploadedAttachment = {
          id: crypto.randomUUID(),
          name: attachmentFile.name,
          type: attachmentFile.type,
          size: attachmentFile.size,
        };
      }
    }

    const message = makeMessage(
      chat.id,
      attachmentFile ? attachmentFile.name : draft,
      currentUserId,
      reply?.id,
    );
    if (!message) return;
    if (uploadedAttachment) {
      message.messageType = "attachment";
      message.attachment = uploadedAttachment;
    }

    if (session === "api" && prefs.typing) {
      liveSocket.send("typing.stop", chat.id);
    }

    setData((d) => ({
      ...d,
      messages: [...d.messages, message],
      conversations: d.conversations.map((c) =>
        c.id === chat.id
          ? { ...c, lastMessage: `You: ${message.content}`, updatedAt: message.createdAt }
          : c,
      ),
    }));
    setDraft("");
    setReply(null);
    setEmoji(false);

    try {
      const sent = await service.sendMessage(message, expiresInSeconds);
      setData((d) => ({
        ...d,
        messages: d.messages.map((m) =>
          m.id === message.id ? { ...sent, senderId: message.senderId } : m,
        ),
      }));
      if (session === "demo") {
        window.setTimeout(
          () =>
            setData((d) => ({
              ...d,
              messages: d.messages.map((m) =>
                m.id === message.id ? { ...m, status: prefs.readReceipts ? "read" : "delivered" } : m,
              ),
            })),
          900,
        );
      }
    } catch (err) {
      setData((d) => ({
        ...d,
        messages: d.messages.map((m) => (m.id === message.id ? { ...m, status: "failed" } : m)),
      }));
      toast.error(err instanceof Error ? err.message : "Failed to send message");
    }
  }

  async function react(id: string, reaction = "❤️") {
    if (session === "api") {
      try {
        const updated = await service.react(id, reaction);
        setData((d) => ({
          ...d,
          messages: d.messages.map((m) => (m.id === id ? updated : m)),
        }));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not update reaction");
      }
      return;
    }
    setData((d) => ({
      ...d,
      messages: d.messages.map((m) => {
        if (m.id !== id) return m;
        const existing = m.reactions.find((r) => r.emoji === reaction);
        return {
          ...m,
          reactions: existing
            ? m.reactions
                .map((r) =>
                  r.emoji === reaction
                    ? {
                        ...r,
                        userIds: r.userIds.includes(currentUserId)
                          ? r.userIds.filter((u) => u !== currentUserId)
                          : [...r.userIds, currentUserId],
                      }
                    : r,
                )
                .filter((r) => r.userIds.length)
            : [...m.reactions, { emoji: reaction, userIds: [currentUserId] }],
        };
      }),
    }));
  }

  async function saveGroupName() {
    if (!chat || editingGroupName === null) return;
    const trimmed = editingGroupName.trim();
    if (!trimmed) return;
    try {
      const updated = await service.updateGroup({ ...chat, name: trimmed });
      setData((d) => ({
        ...d,
        conversations: d.conversations.map((c) => (c.id === chat.id ? updated : c)),
      }));
      setEditingGroupName(null);
      toast.success("Group name updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not rename group");
    }
  }

  return (
    <AppLayout
      section={archived ? "archived" : "chats"}
      onNew={() => setNewChat(true)}
      onGroup={() => update({ group: true })}
    >
      <div className={`messenger ${chat ? "has-chat" : ""}`}>
        <aside className="conversation-sidebar">
          <SidebarHeading
            title={archived ? "Archived" : "Chats"}
            action={
              <IconButton label="New conversation" onClick={() => setNewChat(true)}>
                <SquarePen size={20} />
              </IconButton>
            }
          />
          <div className="conversation-tools">
            <div className="search-box">
              <Search size={18} />
              <input
                aria-label="Search conversations"
                placeholder="Search conversations"
                value={query}
                onChange={(e) => update({ q: e.target.value })}
              />
              <kbd>⌘ K</kbd>
            </div>
            <div className="filter-tabs">
              {["All", "Unread", "Groups"].map((f) => (
                <button
                  key={f}
                  className={filter === f ? "selected" : ""}
                  onClick={() => update({ filter: f })}
                >
                  {f}
                  {f === "Unread" && (
                    <span>{data.conversations.filter((c) => c.unreadCount > 0).length}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="conversation-list">
            {conversations.map((c) => {
              const partner = c.type === "direct" ? resolveConversationPartner(c) : undefined;
              const online = Boolean(partner?.online);
              return (
                <button
                  className={`conversation-item ${chat?.id === c.id ? "selected" : ""}`}
                  onClick={() => select(c.id)}
                  key={c.id}
                >
                  <Avatar name={c.name} color={c.color} online={online} />
                  <div className="conversation-copy">
                    <div className="conversation-line">
                      <strong>{c.name}</strong>
                      <time>{timeLabel(c.updatedAt).replace(" AM", "").replace(" PM", "")}</time>
                    </div>
                    <div className="conversation-line">
                      <p>
                        {c.lastMessage.startsWith("You:") && <CheckCheck size={14} />}
                        <span>{c.lastMessage || "No messages yet"}</span>
                      </p>
                      {c.muted && <BellOff size={13} />}{" "}
                      {c.unreadCount > 0 && <span className="unread-count">{c.unreadCount}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
            {conversations.length === 0 && (
              <div className="small-empty">
                <Search size={28} />
                <h3>No conversations found</h3>
                <p>Try another search or start a new chat.</p>
              </div>
            )}
          </div>
          <div className="sidebar-footer">
            <LockKeyhole size={14} />
            <span>
              {session === "api"
                ? wsStatus === "connected"
                  ? "Live updates connected"
                  : wsStatus === "reconnecting"
                    ? "Reconnecting live updates…"
                    : "Real-time connection standby"
                : "Your space. Just between you."}
            </span>
          </div>
        </aside>
        <main className="chat-panel">
          {chat ? (
            <>
              <header className="chat-header">
                <button
                  className="mobile-back icon-button"
                  aria-label="Back to chats"
                  onClick={() => update({ chat: "" })}
                >
                  <ArrowLeft size={21} />
                </button>
                <button className="chat-person" onClick={() => setDetails(!details)}>
                  <Avatar name={chat.name} color={chat.color} online={!!contact?.online} />
                  <span>
                    <strong>{chat.name}</strong>
                    <small className={contact?.online ? "online-text" : ""}>
                      {chat.type === "group"
                        ? `${chat.members.length} members`
                        : contact?.online
                          ? "Online"
                          : contact?.lastSeen
                            ? `Last seen ${timeLabel(contact.lastSeen)}`
                            : "Offline"}
                    </small>
                  </span>
                </button>
                <div className="chat-header-actions">
                  <IconButton
                    label="Voice call"
                    onClick={() => toast.info("Voice calls are not included in this build.")}
                  >
                    <Phone size={19} />
                  </IconButton>
                  <IconButton
                    label="Video call"
                    onClick={() => toast.info("Video calls are not included in this build.")}
                  >
                    <Video size={21} />
                  </IconButton>
                  <span className="action-divider" />
                  <IconButton
                    label="Search messages"
                    active={messageSearch}
                    onClick={() => {
                      setMessageSearch(!messageSearch);
                      setSearchText("");
                    }}
                  >
                    <Search size={20} />
                  </IconButton>
                  <IconButton
                    label="Conversation information"
                    active={details}
                    onClick={() => setDetails(!details)}
                  >
                    <Info size={20} />
                  </IconButton>
                  <Dropdown.Root>
                    <Dropdown.Trigger asChild>
                      <button aria-label="Conversation menu" className="icon-button">
                        <MoreHorizontal size={21} />
                      </button>
                    </Dropdown.Trigger>
                    <Dropdown.Portal>
                      <Dropdown.Content className="dropdown-menu" align="end">
                        <Dropdown.Item
                          onSelect={() => {
                            changeChat({ muted: !chat.muted });
                            toast.success(
                              chat.muted ? "Notifications enabled" : "Conversation muted",
                            );
                          }}
                        >
                          <BellOff size={15} />
                          {chat.muted ? "Unmute" : "Mute"} conversation
                        </Dropdown.Item>
                        <Dropdown.Item
                          onSelect={() => {
                            changeChat({ archived: !chat.archived });
                            update({ chat: "" });
                            toast.success(
                              chat.archived ? "Conversation restored" : "Conversation archived",
                            );
                          }}
                        >
                          <Archive size={15} />
                          {chat.archived ? "Restore" : "Archive"} conversation
                        </Dropdown.Item>
                        {session === "demo" && (
                          <Dropdown.Item
                            onSelect={() => {
                              if (!prefs.typing) {
                                toast.info("Enable typing indicators in Settings first.");
                                return;
                              }
                              setDemoTyping(true);
                              window.setTimeout(() => setDemoTyping(false), 4000);
                            }}
                          >
                            Demonstrate typing
                          </Dropdown.Item>
                        )}
                        <Dropdown.Item onSelect={() => setConfirm("clear")}>
                          <Trash2 size={15} />
                          Clear my messages
                        </Dropdown.Item>
                      </Dropdown.Content>
                    </Dropdown.Portal>
                  </Dropdown.Root>
                </div>
              </header>
              {messageSearch && (
                <div className="message-search">
                  <Search size={18} />
                  <input
                    autoFocus
                    placeholder="Search in this conversation"
                    aria-label="Search in this conversation"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                  />
                  <span>{visibleMessages.length} results</span>
                  <IconButton
                    label="Close message search"
                    onClick={() => {
                      setMessageSearch(false);
                      setSearchText("");
                    }}
                  >
                    <X size={18} />
                  </IconButton>
                </div>
              )}
              <div className="chat-body-layout">
                <div className="chat-main">
                  <div className="messages-scroll">
                    <div className="privacy-banner">
                      <LockKeyhole size={14} />
                      <span>
                        {session === "api"
                          ? "Signal-inspired space · server-persisted (not E2E encrypted)."
                          : "A little space for your everyday conversations."}
                      </span>
                      <span className="demo-pill">{session === "api" ? "LIVE" : "DEMO"}</span>
                    </div>
                    <div className="date-separator">
                      <span>Messages</span>
                    </div>
                    <div className="message-stack">
                      {visibleMessages.map((m, i) => {
                        const outgoing = m.senderId === currentUserId;
                        const sender = resolveUser(m.senderId);
                        const replied = data.messages.find((r) => r.id === m.replyTo);
                        const repliedSender = replied
                          ? replied.senderId === currentUserId
                            ? "You"
                            : (resolveUser(replied.senderId)?.name ?? chat.name)
                          : "";
                        const grouped = visibleMessages[i - 1]?.senderId === m.senderId;
                        return (
                          <Fragment key={m.id}>
                            {!searchText && unreadMarkers[chat.id] === m.id && (
                              <div className="unread-divider">
                                <span>New messages</span>
                              </div>
                            )}
                            <div
                              className={`message-row ${outgoing ? "outgoing" : "incoming"} ${grouped ? "grouped" : ""}`}
                            >
                              {!outgoing && (
                                <div className="message-avatar">
                                  {!grouped && (
                                    <Avatar
                                      name={sender?.name ?? chat.name}
                                      color={sender?.color ?? chat.color}
                                      size="tiny"
                                    />
                                  )}
                                </div>
                              )}
                              <div className="bubble-wrapper">
                                <div className="message-bubble">
                                  {!grouped && (chat.type === "group" || !outgoing) && (
                                    <strong className="sender-name">
                                      {outgoing ? "You" : (sender?.name ?? chat.name)}
                                    </strong>
                                  )}
                                  {replied && (
                                    <div className="quoted-message">
                                      <strong>{repliedSender}</strong>
                                      <span>{replied.content}</span>
                                    </div>
                                  )}
                                  {m.attachment && !m.isDeleted ? (
                                    <AttachmentBlock
                                      attachment={m.attachment}
                                      showImagePreview={prefs.media}
                                      session={session}
                                    />
                                  ) : (
                                    <p style={m.isDeleted ? { fontStyle: "italic", opacity: 0.7 } : undefined}>
                                      {m.content}
                                    </p>
                                  )}
                                  <span className="message-meta">
                                    {m.expiresAt && !m.isDeleted && (
                                      <Timer size={12} aria-label="Disappearing message" />
                                    )}
                                    <time>{timeLabel(m.createdAt)}</time>
                                    {outgoing && !m.isDeleted &&
                                      (m.status === "failed" ? (
                                        <AlertCircle size={14} aria-label="Failed to send" />
                                      ) : m.status === "read" || m.status === "delivered" ? (
                                        <CheckCheck
                                          size={15}
                                          className={
                                            m.status === "read" && prefs.readReceipts
                                              ? "read-check"
                                              : ""
                                          }
                                        />
                                      ) : (
                                        <Check size={15} />
                                      ))}
                                  </span>
                                </div>
                                {m.reactions.length > 0 && (
                                  <div className="reactions">
                                    {m.reactions.map((r) => (
                                      <button
                                        key={r.emoji}
                                        onClick={() => void react(m.id, r.emoji)}
                                        className={r.userIds.includes(currentUserId) ? "mine" : ""}
                                      >
                                        {r.emoji} <span>{r.userIds.length}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {!m.isDeleted && (
                                  <div className="message-actions">
                                    <IconButton
                                      label={`Reply to message ${i + 1}`}
                                      onClick={() => setReply(m)}
                                    >
                                      <Reply size={15} />
                                    </IconButton>
                                    <IconButton
                                      label={`React to message ${i + 1}`}
                                      onClick={() => void react(m.id)}
                                    >
                                      <Smile size={15} />
                                    </IconButton>
                                    <Dropdown.Root>
                                      <Dropdown.Trigger asChild>
                                        <button
                                          className="icon-button"
                                          aria-label={`More actions for message ${i + 1}`}
                                        >
                                          <MoreHorizontal size={16} />
                                        </button>
                                      </Dropdown.Trigger>
                                      <Dropdown.Portal>
                                        <Dropdown.Content className="dropdown-menu">
                                          <Dropdown.Item
                                            onSelect={() => {
                                              navigator.clipboard
                                                .writeText(m.content)
                                                .then(() => toast.success("Message copied"))
                                                .catch(() => toast.error("Clipboard unavailable"));
                                            }}
                                          >
                                            <Copy size={14} />
                                            Copy message
                                          </Dropdown.Item>
                                          {outgoing && (
                                            <Dropdown.Item onSelect={() => setConfirm(m.id)}>
                                              <Trash2 size={14} />
                                              Delete message
                                            </Dropdown.Item>
                                          )}
                                        </Dropdown.Content>
                                      </Dropdown.Portal>
                                    </Dropdown.Root>
                                  </div>
                                )}
                              </div>
                            </div>
                          </Fragment>
                        );
                      })}
                      {visibleMessages.length === 0 && (
                        <div className="small-empty">
                          <MessageEmpty />
                          <h3>
                            {searchText ? "No matching messages" : "Your conversation starts here"}
                          </h3>
                          <p>
                            {searchText
                              ? "Try another word or phrase."
                              : "Say hello. Make their day."}
                          </p>
                        </div>
                      )}
                      {(activeTyping.length > 0 || demoTyping) && (
                        <div className="typing-indicator">
                          <span>•••</span>
                          {activeTyping.length > 0
                            ? `${activeTyping.map((u) => u.name || "Someone").join(", ")} ${
                                activeTyping.length > 1 ? "are" : "is"
                              } typing…`
                            : `${chat.name} is typing…`}
                          {session === "demo" && <small>demonstration</small>}
                        </div>
                      )}
                      <div ref={endRef} />
                    </div>
                  </div>
                  <div className="composer-area">
                    {reply && (
                      <div className="reply-preview">
                        <Reply size={19} />
                        <span>
                          <strong>
                            Replying to{" "}
                            {reply.senderId === currentUserId
                              ? "yourself"
                              : (resolveUser(reply.senderId)?.name ?? chat.name)}
                          </strong>
                          <small>{reply.content}</small>
                        </span>
                        <IconButton label="Cancel reply" onClick={() => setReply(null)}>
                          <X size={18} />
                        </IconButton>
                      </div>
                    )}
                    {emoji && (
                      <div className="emoji-picker">
                        {[
                          "😀",
                          "😊",
                          "❤️",
                          "👍",
                          "🎉",
                          "☕",
                          "👋",
                          "✨",
                          "😂",
                          "🔥",
                          "💛",
                          "🙌",
                        ].map((e) => (
                          <button
                            key={e}
                            onClick={() => {
                              handleDraftChange(draft + e);
                              setEmoji(false);
                            }}
                          >
                            {e}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="composer">
                      <IconButton label="Attach a file" onClick={() => fileRef.current?.click()}>
                        <Plus size={22} />
                      </IconButton>
                      <input
                        type="file"
                        className="sr-only"
                        ref={fileRef}
                        aria-label="Choose attachment"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void send(file);
                          e.target.value = "";
                        }}
                      />
                      <textarea
                        rows={1}
                        aria-label="Message"
                        placeholder={
                          uploadingFile
                            ? "Uploading attachment..."
                            : `Message ${chat.type === "direct" ? chat.name.split(" ")[0] : chat.name}…`
                        }
                        value={draft}
                        onChange={(e) => handleDraftChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey && prefs.enterSends) {
                            e.preventDefault();
                            void send();
                          }
                        }}
                      />
                      {session === "api" && (
                        <Dropdown.Root>
                          <Dropdown.Trigger asChild>
                            <button
                              type="button"
                              className={`icon-button ${expiresInSeconds ? "active" : ""}`}
                              aria-label="Disappearing message timer"
                              title={
                                expiresInSeconds
                                  ? `Disappears in ${EXPIRY_OPTIONS.find((o) => o.seconds === expiresInSeconds)?.label}`
                                  : "Disappearing messages off"
                              }
                            >
                              <Timer size={20} />
                            </button>
                          </Dropdown.Trigger>
                          <Dropdown.Portal>
                            <Dropdown.Content className="dropdown-menu" align="end">
                              {EXPIRY_OPTIONS.map((opt) => (
                                <Dropdown.Item
                                  key={opt.label}
                                  onSelect={() => setExpiresInSeconds(opt.seconds)}
                                >
                                  <Timer size={14} />
                                  Expire: {opt.label}
                                  {expiresInSeconds === opt.seconds && " ✓"}
                                </Dropdown.Item>
                              ))}
                            </Dropdown.Content>
                          </Dropdown.Portal>
                        </Dropdown.Root>
                      )}
                      <IconButton
                        label="Choose emoji"
                        active={emoji}
                        onClick={() => setEmoji(!emoji)}
                      >
                        <Smile size={22} />
                      </IconButton>
                      <button
                        className="send-button"
                        aria-label="Send message"
                        disabled={!draft.trim() || uploadingFile}
                        onClick={() => void send()}
                      >
                        <Send size={19} />
                      </button>
                    </div>
                    <div className="composer-footer">
                      <LockKeyhole size={11} />
                      <span>
                        {session === "api"
                          ? expiresInSeconds
                            ? `App-level disappearing timer: ${EXPIRY_OPTIONS.find((o) => o.seconds === expiresInSeconds)?.label}`
                            : "Stored on Cipher server · not E2E encrypted"
                          : "Frontend demo · messages stay in this session"}
                      </span>
                      <span className="enter-hint">
                        {prefs.enterSends
                          ? "Enter to send · Shift + Enter for a new line"
                          : "Click send to send a message"}
                      </span>
                    </div>
                  </div>
                </div>
                {details && (
                  <aside className="details-panel">
                    <div className="details-heading">
                      <h2>Conversation info</h2>
                      <IconButton
                        label="Close conversation information"
                        onClick={() => setDetails(false)}
                      >
                        <X size={19} />
                      </IconButton>
                    </div>
                    <Avatar name={chat.name} color={chat.color} size="large" />
                    {editingGroupName !== null ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void saveGroupName();
                        }}
                        style={{ display: "flex", gap: "0.4rem", width: "100%" }}
                      >
                        <input
                          value={editingGroupName}
                          onChange={(e) => setEditingGroupName(e.target.value)}
                          maxLength={60}
                          autoFocus
                        />
                        <button type="submit" className="primary-button">
                          Save
                        </button>
                      </form>
                    ) : (
                      <h2>{chat.name}</h2>
                    )}
                    <p>
                      {chat.type === "group"
                        ? `${chat.members.length} members`
                        : contact?.bio || "Cipher user"}
                    </p>
                    {chat.type === "group" && isCurrentUserAdmin && editingGroupName === null && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => setEditingGroupName(chat.name)}
                      >
                        Rename group
                      </button>
                    )}
                    <div className="details-actions">
                      <button
                        onClick={() => {
                          changeChat({ muted: !chat.muted });
                          toast.success(
                            chat.muted ? "Notifications enabled" : "Conversation muted",
                          );
                        }}
                      >
                        <BellOff size={20} />
                        {chat.muted ? "Unmute" : "Mute"}
                      </button>
                      <button
                        onClick={() => {
                          changeChat({ archived: !chat.archived });
                          update({ chat: "" });
                          toast.success("Conversation moved");
                        }}
                      >
                        <Archive size={20} />
                        {chat.archived ? "Restore" : "Archive"}
                      </button>
                    </div>
                    {chat.type === "group" ? (
                      <>
                        <div className="section-label">
                          MEMBERS
                          {(session === "demo" || isCurrentUserAdmin) && (
                            <button
                              className="icon-button"
                              aria-label="Add group members"
                              onClick={() => setAddMembers(true)}
                            >
                              <Plus size={17} />
                            </button>
                          )}
                        </div>
                        {chat.members.map((m) => {
                          const user = resolveUser(m.userId);
                          if (!user) return null;
                          return (
                            <div className="member-row" key={m.userId}>
                              <Avatar name={user.name} color={user.color} size="small" />
                              <span>
                                {m.userId === currentUserId ? "You" : user.name}
                                <small>{m.role}</small>
                              </span>
                              {m.userId !== currentUserId &&
                                (session === "demo" || isCurrentUserAdmin) && (
                                  <IconButton
                                    label={`Remove ${user.name}`}
                                    onClick={async () => {
                                      if (session === "api") {
                                        try {
                                          const updated = await service.removeGroupMember(
                                            chat.id,
                                            m.userId,
                                          );
                                          setData((d) => ({
                                            ...d,
                                            conversations: d.conversations.map((c) =>
                                              c.id === chat.id ? updated : c,
                                            ),
                                          }));
                                          toast.success(`${user.name} removed`);
                                        } catch (err) {
                                          toast.error(
                                            err instanceof Error
                                              ? err.message
                                              : "Could not remove member",
                                          );
                                        }
                                      } else {
                                        changeChat({
                                          members: chat.members.filter(
                                            (u) => u.userId !== m.userId,
                                          ),
                                        });
                                        toast.success("Member removed from demo group");
                                      }
                                    }}
                                  >
                                    <X size={15} />
                                  </IconButton>
                                )}
                            </div>
                          );
                        })}
                        <button className="danger-button" onClick={() => setConfirm("leave")}>
                          Leave group
                        </button>
                      </>
                    ) : (
                      <div className="detail-block">
                        <span>USERNAME</span>
                        <p>@{contact?.username ?? "unknown"}</p>
                        {contact?.phone && (
                          <>
                            <span>PHONE NUMBER</span>
                            <p>{contact.phone}</p>
                          </>
                        )}
                      </div>
                    )}
                    <div className="security-note">
                      <LockKeyhole size={19} />
                      <strong>Privacy notice</strong>
                      <p>
                        Cipher is Signal-inspired. Genuine end-to-end encryption is not implemented
                        in this application.
                      </p>
                    </div>
                  </aside>
                )}
              </div>
            </>
          ) : (
            <div className="welcome-state">
              <CipherMark />
              <h1>
                Your conversations.
                <br />
                Your privacy. Your space.
              </h1>
              <p>
                A little less noise. A little more connection.
                <br />
                Choose a conversation or start something new.
              </p>
              <button className="primary-button" onClick={() => setNewChat(true)}>
                <SquarePen size={17} />
                Start a conversation
              </button>
              <span>
                <LockKeyhole size={14} />
                {session === "api"
                  ? "Connected to Cipher server · not E2E encrypted"
                  : "Frontend demonstration · no real encryption"}
              </span>
            </div>
          )}
        </main>
      </div>
      {newChat && (
        <Modal title="New conversation" onClose={() => setNewChat(false)}>
          <p className="modal-description">Good conversations start with a hello.</p>
          <button
            className="new-group-row"
            onClick={() => {
              setNewChat(false);
              update({ group: true });
            }}
          >
            <span className="group-art small">
              <UsersRound size={21} />
            </span>
            <strong>Create a group</strong>
            <ChevronRight size={17} />
          </button>
          <div className="section-label">YOUR CONTACTS</div>
          <div className="modal-contact-list">
            {data.contacts.map((c) => (
              <button key={c.id} className="contact-select" onClick={() => void startContact(c.id)}>
                <Avatar name={c.name} color={c.color} online={c.online} />
                <span>
                  {c.name}
                  <small>@{c.username}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
            {data.contacts.length === 0 && (
              <p className="muted-copy">No contacts yet. Add someone from Contacts.</p>
            )}
          </div>
          <Link className="text-link" to="/contacts">
            Manage your contacts
          </Link>
        </Modal>
      )}
      {group && <GroupDialog onClose={() => update({ group: false })} onCreated={select} />}
      {addMembers && chat && (
        <Modal title="Add group members" onClose={() => setAddMembers(false)}>
          <div className="modal-contact-list">
            {data.contacts
              .filter((c) => !chat.members.some((m) => m.userId === c.id))
              .map((c) => (
                <button
                  key={c.id}
                  className="contact-select"
                  onClick={async () => {
                    if (session === "api") {
                      try {
                        const updated = await service.addGroupMember(chat.id, c.id);
                        setData((d) => ({
                          ...d,
                          conversations: d.conversations.map((conv) =>
                            conv.id === chat.id ? updated : conv,
                          ),
                        }));
                        toast.success(`${c.name} added`);
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Could not add member");
                      }
                    } else {
                      changeChat({ members: [...chat.members, { userId: c.id, role: "Member" }] });
                      toast.success(`${c.name} added`);
                    }
                  }}
                >
                  <Avatar name={c.name} color={c.color} />
                  <span>{c.name}</span>
                  <Plus size={18} />
                </button>
              ))}
            {data.contacts.every((c) => chat.members.some((m) => m.userId === c.id)) && (
              <p>All your contacts are already members.</p>
            )}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={
            confirm === "leave"
              ? "Leave this group?"
              : confirm === "clear"
                ? "Clear your messages?"
                : "Delete this message?"
          }
          onClose={() => setConfirm(null)}
        >
          <p className="modal-description">
            {session === "api"
              ? "This change will be saved to the server. This action cannot be undone."
              : "This only changes your local demonstration. This action cannot be undone."}
          </p>
          <div className="modal-buttons">
            <button className="secondary-button" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className="danger-button"
              onClick={async () => {
                try {
                  if (confirm === "leave" && selectedId) {
                    if (session === "api") await service.leaveConversation(selectedId);
                    setData((d) => ({
                      ...d,
                      conversations: d.conversations.filter((c) => c.id !== selectedId),
                    }));
                    update({ chat: "" });
                    toast.success("You left the group");
                  } else if (confirm === "clear" && selectedId) {
                    if (session === "api") await service.clearMessages(selectedId);
                    setData((d) => ({
                      ...d,
                      messages: d.messages.map((m) =>
                        m.conversationId === selectedId && m.senderId === currentUserId
                          ? { ...m, isDeleted: true, content: "This message was deleted" }
                          : m,
                      ),
                    }));
                    toast.success("Messages cleared");
                  } else {
                    if (session === "api") await service.deleteMessage(confirm);
                    setData((d) => ({
                      ...d,
                      messages: d.messages.map((m) =>
                        m.id === confirm
                          ? {
                              ...m,
                              isDeleted: true,
                              content: "This message was deleted",
                              attachment: null,
                            }
                          : m,
                      ),
                    }));
                    toast.success("Message deleted");
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Action failed");
                } finally {
                  setConfirm(null);
                }
              }}
            >
              Confirm
            </button>
          </div>
        </Modal>
      )}
    </AppLayout>
  );
}

function AttachmentBlock({
  attachment,
  showImagePreview,
  session,
}: {
  attachment: Attachment;
  showImagePreview: boolean;
  session: "demo" | "api";
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const isImage = attachment.type.startsWith("image/");

  useEffect(() => {
    if (session !== "api" || !isImage || !showImagePreview || !attachment.url) return;
    let active = true;
    let createdUrl: string | null = null;
    void apiService
      .fetchUploadBlobUrl(attachment.url)
      .then((blobUrl) => {
        if (!active) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdUrl = blobUrl;
        setPreviewUrl(blobUrl);
      })
      .catch(() => {
        /* fallback to file card */
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.url, isImage, session, showImagePreview]);

  async function handleDownload() {
    if (!attachment.url) return;
    try {
      const blobUrl = await apiService.fetchUploadBlobUrl(attachment.url);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = attachment.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      toast.error("Could not download attachment");
    }
  }

  if (previewUrl) {
    return (
      <div className="attachment-message" style={{ flexDirection: "column", alignItems: "flex-start" }}>
        <img
          src={previewUrl}
          alt={attachment.name}
          style={{ maxWidth: "240px", maxHeight: "200px", borderRadius: "0.6rem", objectFit: "cover" }}
        />
        <button
          type="button"
          className="text-link"
          onClick={() => void handleDownload()}
          style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", fontSize: "0.75rem" }}
        >
          <Download size={12} /> {attachment.name}
        </button>
      </div>
    );
  }

  return (
    <div className="attachment-message">
      <FileText size={26} />
      <span>
        {attachment.name}
        <small>
          {Math.max(1, Math.ceil(attachment.size / 1024))} KB ·{" "}
          {attachment.url ? "encrypted-at-rest? no, server file" : "local preview only"}
        </small>
      </span>
      {attachment.url && session === "api" && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Download ${attachment.name}`}
          onClick={() => void handleDownload()}
        >
          <Download size={16} />
        </button>
      )}
    </div>
  );
}

function MessageEmpty() {
  return <Paperclip size={27} />;
}
