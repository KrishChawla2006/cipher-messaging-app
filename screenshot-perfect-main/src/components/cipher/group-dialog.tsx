import { useState } from "react";
import { UsersRound, Check, Search } from "lucide-react";
import { toast } from "sonner";
import { useCipher } from "@/contexts/cipher";
import { apiService, mockService } from "@/services/cipher";
import { Avatar, Modal } from "./shared";

export function GroupDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { data, setData, session } = useCipher();
  const service = session === "api" ? apiService : mockService;
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  async function create() {
    if (!name.trim() || !selected.length || creating) return;
    setCreating(true);
    try {
      const currentUserId = data.user.id || "me";
      const group = await service.createGroup({
        id: crypto.randomUUID(),
        type: "group",
        name: name.trim(),
        members: [currentUserId, ...selected].map((userId, i) => ({
          userId,
          role: i === 0 ? "Admin" : "Member",
        })),
        lastMessage: "Group created. Say hello!",
        unreadCount: 0,
        updatedAt: new Date().toISOString(),
        muted: false,
        archived: false,
        color: "blue",
      });
      setData((d) => ({
        ...d,
        conversations: d.conversations.some((c) => c.id === group.id)
          ? d.conversations.map((c) => (c.id === group.id ? group : c))
          : [group, ...d.conversations],
      }));
      toast.success("Your group is ready");
      onCreated(group.id);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create group");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal title="Create a group" onClose={onClose}>
      <div className="group-art">
        <UsersRound size={28} />
      </div>
      <label className="field-label">
        Group name
        <input
          placeholder="e.g. Weekend plans"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
        />
      </label>
      <div className="section-label">
        ADD MEMBERS <span>{selected.length} selected</span>
      </div>
      <div className="search-box">
        <Search size={17} />
        <input
          aria-label="Search group members"
          placeholder="Search contacts"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="modal-contact-list">
        {data.contacts
          .filter((c) => c.name.toLowerCase().includes(q.toLowerCase()))
          .map((c) => (
            <button
              className="contact-select"
              key={c.id}
              aria-pressed={selected.includes(c.id)}
              onClick={() =>
                setSelected((s) =>
                  s.includes(c.id) ? s.filter((id) => id !== c.id) : [...s, c.id],
                )
              }
            >
              <Avatar name={c.name} color={c.color} />
              <span>
                {c.name}
                <small>@{c.username}</small>
              </span>
              <i className={`select-check ${selected.includes(c.id) ? "checked" : ""}`}>
                {selected.includes(c.id) && <Check size={14} />}
              </i>
            </button>
          ))}
        {data.contacts.length === 0 && (
          <p className="muted-copy">Add contacts first before creating a group.</p>
        )}
      </div>
      <button
        className="primary-button full"
        disabled={!name.trim() || !selected.length || creating}
        onClick={() => void create()}
      >
        {creating
          ? "Creating group..."
          : `Create group${selected.length > 0 ? ` · ${selected.length + 1} members` : ""}`}
      </button>
    </Modal>
  );
}
