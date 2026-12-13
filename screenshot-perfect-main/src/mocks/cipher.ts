import type { DemoData, Message, User } from "@/types/cipher";
const names = [
  "Alex Morgan",
  "Sarah Wilson",
  "Rahul Sharma",
  "Emily Johnson",
  "Daniel Smith",
  "Priya Kapoor",
  "Michael Brown",
  "Jessica Taylor",
];
export const demoUser: User = {
  id: "me",
  name: "Jamie Parker",
  username: "jamie.parker",
  phone: "+1 415 555 0128",
  color: "blue",
  online: true,
  bio: "Making room for good conversations.",
};
const contacts = names.map((name, i) => ({
  id: `u${i}`,
  name,
  username: name.toLowerCase().replace(" ", "."),
  phone: `+1 415 555 010${i}`,
  color: ["peach", "purple", "mint", "rose", "sand", "blue", "purple", "mint"][i] ?? "blue",
  online: [0, 2, 3, 5].includes(i),
  bio:
    ["Designing a little, dreaming a lot.", "One day at a time.", "Always curious."][i % 3] ?? "",
}));
const snippets = [
  "Sounds like a plan! See you then 👋",
  "I sent you the updated designs",
  "You: That’s a great idea!",
  "Thank you so much! 💛",
  "Are we still on for tomorrow?",
  "You: I’ll take a look tonight",
  "Sarah: The new version looks amazing ✨",
  "Michael: Anyone up for a coffee?",
];
const script = [
  [
    "Hey Jamie! How’s your morning going?",
    "Hey Alex! Pretty good, just wrapping up some work. How about you?",
  ],
  [
    "Good! I finally tried that coffee place you recommended ☕",
    "Oh nice! The one on Valencia Street?",
  ],
  [
    "Yes! Their oat milk latte is incredible. You were right.",
    "Told you! It’s officially my favorite spot now 😄",
  ],
  ["We should go together sometime this week.", "Definitely. How does Thursday afternoon sound?"],
  ["Thursday works perfectly! Around 3?", "3 it is. I’ll meet you there!"],
  ["Sounds like a plan! See you then 👋"],
];
const otherScripts = [
  [
    "Hey! I’ve been working on the new screens.",
    "The spacing is looking much better.",
    "Could you check the mobile version too?",
    "Of course, I have some time this afternoon.",
    "Perfect. I sent you the updated designs",
  ],
  [
    "Did you see the article I shared?",
    "Not yet! Is it the one about creative routines?",
    "Yes, thought you might find it interesting.",
    "I love the idea of a no-meeting morning.",
    "That’s a great idea!",
  ],
  [
    "Thanks for helping with the presentation yesterday.",
    "Anytime! Your story really brought it together.",
    "The team loved it.",
    "That makes me so happy to hear.",
    "Thank you so much! 💛",
  ],
  [
    "Hey Jamie, hope your week is going well.",
    "Thanks! It’s been a busy one.",
    "Same here. I could use a little break.",
    "Let’s catch up over lunch.",
    "Are we still on for tomorrow?",
  ],
  [
    "Found a really interesting little bookshop today.",
    "Send me the address!",
    "It’s on the corner, right by the park.",
    "They have a whole section on architecture.",
    "I’ll take a look tonight",
  ],
  [
    "Welcome to our little project space!",
    "Excited to get started with everyone.",
    "I added the notes from our last discussion.",
    "Thanks! The direction feels really clear.",
    "Let’s share our first drafts tomorrow.",
    "The new version looks amazing ✨",
  ],
  [
    "It’s been way too long, friends.",
    "We need a proper catch-up soon!",
    "How about this weekend?",
    "Saturday works for me.",
    "Same! Let’s find somewhere outside.",
    "Anyone up for a coffee?",
  ],
];
const conversations = Array.from({ length: 8 }, (_, i) => ({
  id: `c${i}`,
  type: i < 6 ? ("direct" as const) : ("group" as const),
  name: contacts[i]?.name ?? "",
  members: (i < 6 ? ["me", `u${i}`] : ["me", "u0", "u1", "u2", "u6"]).map((userId, n) => ({
    userId,
    role: n === 0 ? ("Admin" as const) : ("Member" as const),
  })),
  lastMessage: snippets[i] ?? "",
  unreadCount: [2, 1, 0, 0, 3, 0, 5, 0][i] ?? 0,
  updatedAt: `2026-12-12T${String(10 - Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "15" : "42"}:00`,
  muted: i === 7,
  archived: false,
  color: contacts[i]?.color ?? "blue",
}));
conversations[6]!.name = "Project Team";
conversations[6]!.color = "blue";
conversations[7]!.name = "College Friends";
conversations[7]!.color = "purple";
const messages: Message[] = conversations.flatMap((c, i) =>
  (i === 0 ? script.flat() : (otherScripts[i - 1] ?? [])).map((content, n) => ({
    id: `${c.id}-m${n}`,
    conversationId: c.id,
    senderId: n % 2 === 0 ? `u${i < 6 ? i : n % 3}` : "me",
    content,
    messageType: "text",
    createdAt: `2026-12-12T10:${String(20 + n * 2).padStart(2, "0")}:00`,
    status: n === 3 ? "delivered" : "read",
    reactions: n === 4 && i === 0 ? [{ emoji: "❤️", userIds: ["me"] }] : [],
  })),
);
export function createDemoData(): DemoData {
  return structuredClone({ user: demoUser, contacts, conversations, messages });
}
