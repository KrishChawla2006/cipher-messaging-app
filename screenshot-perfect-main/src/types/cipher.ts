export interface User {
  id: string;
  name: string;
  username: string;
  phone: string;
  color: string;
  online: boolean;
  bio: string;
  avatarUrl?: string | null;
  email?: string | null;
  lastSeen?: string | null;
}

export interface Contact extends User {}

export interface ConversationMember {
  userId: string;
  role: "Admin" | "Member";
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  url?: string | null;
}

export interface MessageReceipt {
  userId: string;
  status: Message["status"];
  at: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  messageType: "text" | "attachment" | "system";
  createdAt: string;
  status: "sending" | "sent" | "delivered" | "read" | "failed";
  replyTo?: string | null;
  reactions: MessageReaction[];
  attachment?: Attachment | null;
  expiresAt?: string | null;
  isDeleted?: boolean;
}

export interface Conversation {
  id: string;
  type: "direct" | "group";
  name: string;
  avatarUrl?: string | null;
  members: ConversationMember[];
  participants?: User[];
  lastMessage: string;
  unreadCount: number;
  updatedAt: string;
  muted: boolean;
  archived: boolean;
  color: string;
}

export interface DemoData {
  user: User;
  contacts: Contact[];
  conversations: Conversation[];
  messages: Message[];
}

export interface BackendPreferences {
  theme: "light" | "dark" | "system";
  notificationsEnabled: boolean;
  readReceiptsEnabled: boolean;
}
