import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  UserRound,
  Palette,
  ShieldCheck,
  Bell,
  MessageSquare,
  ChevronRight,
  Sun,
  Moon,
  Monitor,
  LockKeyhole,
  LogOut,
  Check,
  Pencil,
} from "lucide-react";
import * as Switch from "@radix-ui/react-switch";
import { toast } from "sonner";
import { useCipher } from "@/contexts/cipher";
import { apiService, mockService } from "@/services/cipher";
import { AppLayout, SidebarHeading } from "./layout";
import { Avatar } from "./shared";

const sections = [
  {
    id: "profile",
    name: "Profile",
    icon: UserRound,
    desc: "The little things that make you, you.",
  },
  { id: "appearance", name: "Appearance", icon: Palette, desc: "Make yourself at home." },
  { id: "privacy", name: "Privacy", icon: ShieldCheck, desc: "Your space, on your terms." },
  {
    id: "notifications",
    name: "Notifications",
    icon: Bell,
    desc: "Stay in the loop. Without the noise.",
  },
  { id: "chats", name: "Chats", icon: MessageSquare, desc: "A conversation that feels natural." },
];

export function SettingsPage({
  section,
  onSection,
}: {
  section: string;
  onSection: (s: string) => void;
}) {
  const { data, setData, prefs, setPrefs, session, signOut } = useCipher();
  const service = session === "api" ? apiService : mockService;
  const navigate = useNavigate();
  const [name, setName] = useState(data.user.name);
  const [username, setUsername] = useState(data.user.username);
  const [bio, setBio] = useState(data.user.bio);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(data.user.name);
    setUsername(data.user.username);
    setBio(data.user.bio);
  }, [data.user.name, data.user.username, data.user.bio]);

  const active = sections.find((s) => s.id === section) ?? sections[0]!;

  function toggle(
    key: "readReceipts" | "typing" | "online" | "notifications" | "sound" | "enterSends" | "media",
    value: boolean,
  ) {
    setPrefs((p) => ({ ...p, [key]: value }));
    if (session === "api") {
      if (key === "readReceipts") {
        void service.updatePreferences({ readReceiptsEnabled: value }).catch(() => {
          toast.error("Could not save read receipt preference");
        });
      } else if (key === "notifications") {
        void service.updatePreferences({ notificationsEnabled: value }).catch(() => {
          toast.error("Could not save notification preference");
        });
      }
    }
  }

  function selectTheme(theme: "light" | "dark" | "system") {
    setPrefs((p) => ({ ...p, theme }));
    if (session === "api") {
      void service.updatePreferences({ theme }).catch(() => {
        toast.error("Could not save theme preference");
      });
    }
  }

  async function handleSignOut() {
    await signOut();
    toast.success("Signed out");
    void navigate({ to: "/login" });
  }

  return (
    <AppLayout section="settings">
      <div className="settings-layout">
        <aside className="settings-sidebar">
          <SidebarHeading title="Settings" />
          <div className="settings-profile">
            <Avatar name={data.user.name || "Cipher User"} color={data.user.color || "blue"} />
            <span>
              <strong>{data.user.name || "Cipher User"}</strong>
              <small>@{data.user.username || "guest"}</small>
            </span>
          </div>
          <div className="settings-nav">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => onSection(s.id)}
                className={active.id === s.id ? "selected" : ""}
              >
                <s.icon size={20} />
                <span>{s.name}</span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <div className="settings-version">
            <span>Cipher</span>
            <small>{session === "api" ? "Version 1.0 · Connected" : "Version 1.0 · Local demo"}</small>
            {session === "api" ? (
              <button
                type="button"
                className="text-link"
                onClick={() => void handleSignOut()}
                style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", padding: 0 }}
              >
                <LogOut size={15} />
                Sign out
              </button>
            ) : (
              <Link to="/login">
                <LogOut size={15} />
                Sign in with account
              </Link>
            )}
          </div>
        </aside>
        <main className="settings-content">
          <span className="eyebrow">A SPACE THAT'S YOURS</span>
          <h1>{active.name}</h1>
          <p className="settings-intro">{active.desc}</p>
          {active.id === "profile" && (
            <>
              <div className="profile-editor-avatar">
                <Avatar name={name || "You"} color={data.user.color || "blue"} size="large" />
                <button
                  className="icon-button"
                  aria-label="Change avatar color"
                  onClick={async () => {
                    const colors = ["blue", "purple", "mint", "peach", "rose"];
                    const nextColor =
                      colors[(colors.indexOf(data.user.color) + 1) % colors.length] ?? "blue";
                    setData((d) => ({
                      ...d,
                      user: { ...d.user, color: nextColor },
                    }));
                    if (session === "api") {
                      try {
                        const updated = await service.updateProfile({ color: nextColor });
                        setData((d) => ({ ...d, user: updated }));
                      } catch {
                        toast.error("Could not update avatar color");
                        return;
                      }
                    }
                    toast.success("Avatar color updated");
                  }}
                >
                  <Pencil size={16} />
                </button>
                <span>
                  Keep it personal.<small>Click the pencil to change your avatar color.</small>
                </span>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!name.trim() || username.trim().length < 3) {
                    toast.error("Enter a name and a username of at least 3 characters.");
                    return;
                  }
                  setSaving(true);
                  try {
                    const updated = await service.updateProfile({
                      name: name.trim(),
                      username: username.trim(),
                      bio,
                    });
                    setData((d) => ({
                      ...d,
                      user: { ...d.user, ...updated },
                    }));
                    toast.success("Profile updated");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Could not update profile");
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <label className="field-label">
                  Display name
                  <input value={name} onChange={(e) => setName(e.target.value)} required />
                </label>
                <label className="field-label">
                  Username
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    minLength={3}
                  />
                  <small>This is how people find you on Cipher.</small>
                </label>
                <label className="field-label">
                  About you
                  <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={140} />
                  <small>{bio.length}/140 characters</small>
                </label>
                <button className="primary-button" type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </form>
            </>
          )}
          {active.id === "appearance" && (
            <>
              <h2 className="settings-section-title">Theme</h2>
              <p className="muted-copy">Choose the view that feels right for you.</p>
              <div className="theme-options">
                {[
                  { id: "light", name: "Light", icon: Sun },
                  { id: "dark", name: "Dark", icon: Moon },
                  { id: "system", name: "System", icon: Monitor },
                ].map((t) => (
                  <button
                    key={t.id}
                    className={`theme-option theme-${t.id} ${prefs.theme === t.id ? "selected" : ""}`}
                    onClick={() => selectTheme(t.id as "light" | "dark" | "system")}
                  >
                    <div className="theme-preview">
                      <span />
                      <div>
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                    <span>
                      <t.icon size={16} />
                      {t.name}
                      {prefs.theme === t.id && <Check size={15} />}
                    </span>
                  </button>
                ))}
              </div>
              <div className="settings-callout">
                <Sun size={23} />
                <div>
                  <strong>Easy on the eyes</strong>
                  <p>System mode follows your device's appearance automatically.</p>
                </div>
              </div>
            </>
          )}
          {active.id === "privacy" && (
            <>
              <div className="settings-callout">
                <LockKeyhole size={25} />
                <div>
                  <strong>Privacy disclaimer</strong>
                  <p>
                    Cipher is Signal-inspired and stores messages in SQLite for this application.
                    Genuine end-to-end encryption (Signal Protocol) is not implemented.
                  </p>
                </div>
              </div>
              <Toggle
                title="Read receipts"
                desc="Let others know when you've read their messages."
                checked={prefs.readReceipts}
                onChange={(v) => toggle("readReceipts", v)}
              />
              <Toggle
                title="Typing indicators"
                desc="Share when you are typing in active conversations."
                checked={prefs.typing}
                onChange={(v) => toggle("typing", v)}
              />
              <Toggle
                title="Show online status"
                desc="Display your online indicator in the navigation rail."
                checked={prefs.online}
                onChange={(v) => toggle("online", v)}
              />
              <button
                className="settings-row-button"
                onClick={() => toast.info("No blocked contacts.")}
              >
                <span>
                  Blocked contacts<small>Manage who can contact you</small>
                </span>
                <span>
                  0 <ChevronRight size={17} />
                </span>
              </button>
            </>
          )}
          {active.id === "notifications" && (
            <>
              <Toggle
                title="Message notifications"
                desc="Save your notification preference to your account."
                checked={prefs.notifications}
                onChange={(v) => toggle("notifications", v)}
              />
              <Toggle
                title="Sound notifications"
                desc="Local sound preference for incoming alerts."
                checked={prefs.sound}
                onChange={(v) => toggle("sound", v)}
              />
            </>
          )}
          {active.id === "chats" && (
            <>
              <Toggle
                title="Enter to send"
                desc="Turn off to use Enter for new lines and click the send button."
                checked={prefs.enterSends}
                onChange={(v) => toggle("enterSends", v)}
              />
              <Toggle
                title="Media previews"
                desc="Show inline previews for image attachments."
                checked={prefs.media}
                onChange={(v) => toggle("media", v)}
              />
              <Link
                to="/chat"
                search={{ archived: true, chat: "" }}
                className="settings-row-button"
              >
                <span>
                  Archived conversations<small>Find conversations you've set aside</small>
                </span>
                <ChevronRight size={17} />
              </Link>
            </>
          )}
          <div className="settings-bottom">
            <LockKeyhole size={14} />
            <span>
              {session === "api"
                ? "Profile, theme, and privacy preferences sync with your account."
                : "Preferences apply to this local demo session."}
            </span>
          </div>
        </main>
      </div>
    </AppLayout>
  );
}

function Toggle({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="toggle-row">
      <div>
        <label htmlFor={title}>{title}</label>
        <p>{desc}</p>
      </div>
      <Switch.Root
        id={title}
        className="switch-control"
        checked={checked}
        onCheckedChange={onChange}
      >
        <Switch.Thumb className="switch-thumb" />
      </Switch.Root>
    </div>
  );
}
