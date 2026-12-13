import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import {
  MessageSquare,
  Users,
  Archive,
  Settings,
  SquarePen,
  UsersRound,
  LockKeyhole,
  ChevronDown,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useCipher } from "@/contexts/cipher";
import { getAccessToken, isDemoModeEnabled } from "@/services/cipher";
import { Avatar, CipherMark } from "./shared";

export function AppLayout({
  children,
  section = "chats",
  onNew,
  onGroup,
}: {
  children: ReactNode;
  section?: string;
  onNew?: () => void;
  onGroup?: () => void;
}) {
  const { data, prefs, session, authReady, wsStatus } = useCipher();
  const hydrated = useHydrated();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authReady || typeof window === "undefined") return;
    const isDemoQuery = new URLSearchParams(window.location.search).get("demo") === "true";
    if (!getAccessToken() && session !== "api" && !isDemoModeEnabled() && !isDemoQuery) {
      void navigate({ to: "/login", replace: true });
    }
  }, [authReady, session, navigate]);

  useEffect(() => {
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

  const hasUnread = data.conversations.some((c) => c.unreadCount > 0);
  const lockTitle =
    session === "api"
      ? `Connected (${wsStatus}) · End-to-end encryption is not implemented`
      : "Frontend demonstration · End-to-end encryption is not implemented";

  return (
    <div className="app-shell">
      <nav className="nav-rail" aria-label="Main navigation">
        <Link to="/" className="brand-link" aria-label="Cipher home">
          <CipherMark />
          <span className="rail-brand-name">Cipher</span>
        </Link>
        <div className="rail-top">
          <Link
            to="/chat"
            className={`rail-item ${section === "chats" ? "selected" : ""}`}
            title="Chats"
            aria-label="Chats"
          >
            <span className="rail-icon">
              <MessageSquare size={22} />
              {hasUnread && <i className="rail-notification" />}
            </span>
            <span>Chats</span>
          </Link>
          <Link to="/contacts" className={`rail-item ${section === "contacts" ? "selected" : ""}`}>
            <Users size={22} />
            <span>Contacts</span>
          </Link>
          <Link
            to="/chat"
            search={{ archived: true }}
            className={`rail-item ${section === "archived" ? "selected" : ""}`}
          >
            <Archive size={22} />
            <span>Archived</span>
          </Link>
        </div>
        <div className="rail-actions">
          {onNew ? (
            <button className="rail-item" onClick={onNew} title="New message">
              <SquarePen size={22} />
              <span>New chat</span>
            </button>
          ) : (
            <Link to="/contacts" className="rail-item">
              <SquarePen size={22} />
              <span>New chat</span>
            </Link>
          )}
          {onGroup ? (
            <button className="rail-item" onClick={onGroup} title="New group">
              <UsersRound size={22} />
              <span>New group</span>
            </button>
          ) : (
            <Link to="/chat" search={{ group: true }} className="rail-item">
              <UsersRound size={22} />
              <span>New group</span>
            </Link>
          )}
        </div>
        <div className="rail-bottom">
          <span className="rail-lock" title={lockTitle}>
            <LockKeyhole size={19} />
          </span>
          <Link
            to="/settings"
            className={`rail-item ${section === "settings" ? "selected" : ""}`}
            aria-label="Settings"
          >
            <Settings size={22} />
            <span>Settings</span>
          </Link>
          <Link to="/settings" aria-label="Your profile" className="profile-link">
            <Avatar
              name={data.user.name || "Cipher User"}
              color={data.user.color || "blue"}
              online={session === "api" ? wsStatus === "connected" && prefs.online : prefs.online}
              size="small"
            />
          </Link>
        </div>
      </nav>
      <div className="app-content">
        {hydrated && (
          <span className="sr-only" data-testid="app-ready">
            Application ready
          </span>
        )}
        {children}
      </div>
    </div>
  );
}

export function SidebarHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="sidebar-heading">
      <div className="sidebar-title">
        <h1>{title}</h1>
        <ChevronDown size={17} />
      </div>
      {action}
    </div>
  );
}
