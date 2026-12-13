import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search, Plus, MessageSquare, Users, ArrowUpRight, UserPlus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useCipher } from "@/contexts/cipher";
import { apiService, mockService } from "@/services/cipher";
import type { User } from "@/types/cipher";
import { AppLayout } from "./layout";
import { Avatar, Modal } from "./shared";

const schema = z.object({
  name: z.string().optional(),
  username: z.string().min(3, "Enter a username or phone number."),
});

export function Contacts({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const { data, setData, session } = useCipher();
  const service = session === "api" ? apiService : mockService;
  const [adding, setAdding] = useState(false);
  const [directoryResults, setDirectoryResults] = useState<User[]>([]);
  const [searchingDirectory, setSearchingDirectory] = useState(false);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (session !== "api" || !query.trim()) {
      setDirectoryResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchingDirectory(true);
      void service
        .searchUsers(query.trim())
        .then((users) => {
          if (active) setDirectoryResults(users);
        })
        .catch(() => {
          if (active) setDirectoryResults([]);
        })
        .finally(() => {
          if (active) setSearchingDirectory(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, session, service]);

  async function start(id: string) {
    if (session === "api") {
      try {
        const conversation = await service.startDirect(id);
        setData((d) => ({
          ...d,
          conversations: d.conversations.some((c) => c.id === conversation.id)
            ? d.conversations.map((c) => (c.id === conversation.id ? conversation : c))
            : [conversation, ...d.conversations],
        }));
        void navigate({ to: "/chat", search: { chat: conversation.id } });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not start conversation");
      }
      return;
    }
    const existing = data.conversations.find(
      (c) => c.type === "direct" && c.members.some((m) => m.userId === id),
    );
    if (existing) {
      void navigate({ to: "/chat", search: { chat: existing.id } });
      return;
    }
    const contact = data.contacts.find((c) => c.id === id);
    if (!contact) return;
    const conversation = {
      id: crypto.randomUUID(),
      type: "direct" as const,
      name: contact.name,
      color: contact.color,
      members: [
        { userId: data.user.id || "me", role: "Member" as const },
        { userId: id, role: "Member" as const },
      ],
      lastMessage: "Start a conversation",
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      muted: false,
      archived: false,
    };
    setData((d) => ({ ...d, conversations: [conversation, ...d.conversations] }));
    void navigate({ to: "/chat", search: { chat: conversation.id } });
  }

  async function addByUser(user: User) {
    try {
      const added = await service.addContact({ userId: user.id, username: user.username });
      setData((d) => ({
        ...d,
        contacts: d.contacts.some((c) => c.id === added.id) ? d.contacts : [...d.contacts, added],
      }));
      toast.success(`${added.name} added to contacts`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add contact");
    }
  }

  async function remove(contactId: string, contactName: string) {
    try {
      await service.removeContact(contactId);
      setData((d) => ({
        ...d,
        contacts: d.contacts.filter((c) => c.id !== contactId),
      }));
      toast.success(`${contactName} removed from contacts`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove contact");
    }
  }

  const filteredContacts = data.contacts.filter((c) =>
    `${c.name} ${c.username}`.toLowerCase().includes(query.toLowerCase()),
  );
  const nonContactMatches = directoryResults.filter(
    (u) => !data.contacts.some((c) => c.id === u.id),
  );

  return (
    <AppLayout section="contacts">
      <div className="workspace-page">
        <header className="workspace-header">
          <div>
            <span className="eyebrow">YOUR PEOPLE</span>
            <h1>Better together.</h1>
            <p>A familiar face is always a good place to start.</p>
          </div>
          <button className="primary-button" onClick={() => setAdding(true)}>
            <Plus size={18} />
            Add contact
          </button>
        </header>
        <div className="content-toolbar">
          <div>
            <h2>
              Contacts <span>{data.contacts.length}</span>
            </h2>
            <p>Your connections, all in one place.</p>
          </div>
          <div className="search-box">
            <Search size={18} />
            <input
              aria-label="Search contacts"
              placeholder="Search contacts or people…"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="contacts-grid">
          {filteredContacts.map((c) => (
            <article className="contact-card" key={c.id}>
              <div className="contact-card-top">
                <Avatar name={c.name} color={c.color} online={c.online} size="large" />
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <span className={`status-tag ${c.online ? "is-online" : ""}`}>
                    {c.online ? "Online" : "Offline"}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${c.name}`}
                    title={`Remove ${c.name}`}
                    onClick={() => void remove(c.id, c.name)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <h3>{c.name}</h3>
              <p>@{c.username}</p>
              <span className="contact-bio">{c.bio || "Available on Cipher"}</span>
              <button className="contact-message" onClick={() => void start(c.id)}>
                <MessageSquare size={16} />
                Message
                <ArrowUpRight size={16} />
              </button>
            </article>
          ))}
        </div>

        {session === "api" && query.trim().length > 0 && (
          <div style={{ marginTop: "2rem" }}>
            <div className="section-label">
              DISCOVER PEOPLE {searchingDirectory ? "· SEARCHING..." : `· ${nonContactMatches.length}`}
            </div>
            {nonContactMatches.length > 0 ? (
              <div className="contacts-grid">
                {nonContactMatches.map((u) => (
                  <article className="contact-card" key={u.id}>
                    <div className="contact-card-top">
                      <Avatar name={u.name} color={u.color} online={u.online} size="large" />
                      <span className={`status-tag ${u.online ? "is-online" : ""}`}>
                        {u.online ? "Online" : "Offline"}
                      </span>
                    </div>
                    <h3>{u.name}</h3>
                    <p>@{u.username}</p>
                    <span className="contact-bio">{u.bio || "Cipher user"}</span>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button className="contact-message" onClick={() => void addByUser(u)}>
                        <UserPlus size={16} />
                        Add contact
                      </button>
                      <button className="contact-message" onClick={() => void start(u.id)}>
                        <MessageSquare size={16} />
                        Message
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              !searchingDirectory && (
                <p className="muted-copy">No additional registered users match “{query}”.</p>
              )
            )}
          </div>
        )}

        {filteredContacts.length === 0 && nonContactMatches.length === 0 && (
          <div className="small-empty">
            <Users size={35} />
            <h3>No contacts found</h3>
            <p>
              {query
                ? "Try another username or add someone new."
                : "Add a contact by username to start chatting."}
            </p>
          </div>
        )}
        <div className="page-demo-note">
          {session === "api"
            ? "Connected to Cipher backend · your contacts persist across sessions."
            : "A circle of familiar faces. All contacts here are demonstration data."}
        </div>
      </div>
      {adding && (
        <Modal title="Add a contact" onClose={() => setAdding(false)}>
          <form
            onSubmit={handleSubmit(async (values) => {
              const cleanedUsername = values.username.trim().replace(/^@/, "");
              if (data.contacts.some((c) => c.username.toLowerCase() === cleanedUsername.toLowerCase())) {
                toast.error("This contact already exists");
                return;
              }
              try {
                const contact = await service.addContact({
                  ...(values.name?.trim() ? { name: values.name.trim() } : {}),
                  username: cleanedUsername,
                });
                setData((d) => ({ ...d, contacts: [...d.contacts, contact] }));
                setAdding(false);
                reset();
                toast.success("Contact added");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Could not add contact");
              }
            })}
          >
            <p className="modal-description">
              Enter their registered Cipher username or phone number.
            </p>
            <label className="field-label">
              Username or phone number
              <input placeholder="@username or +1 555…" {...register("username")} />
              {errors.username && <small className="form-error">{errors.username.message}</small>}
            </label>
            {session !== "api" && (
              <label className="field-label">
                Name (optional)
                <input placeholder="Their display name" {...register("name")} />
                {errors.name && <small className="form-error">{errors.name.message}</small>}
              </label>
            )}
            <button type="submit" className="primary-button full" disabled={isSubmitting}>
              {isSubmitting ? "Adding..." : "Add contact"}
            </button>
          </form>
        </Modal>
      )}
    </AppLayout>
  );
}
