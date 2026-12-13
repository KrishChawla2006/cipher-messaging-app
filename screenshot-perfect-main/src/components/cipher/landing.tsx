import { Link, useHydrated } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  MessageCircle,
  UsersRound,
  SlidersHorizontal,
  LockKeyhole,
  Smile,
  Plus,
  Send,
  Search,
  MessageSquare,
  Users,
  Settings,
  Heart,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { useCipher } from "@/contexts/cipher";
import { Avatar, CipherMark } from "./shared";
export function Landing() {
  const ready = useHydrated();
  return (
    <div className="landing-page">
      {ready && (
        <span className="sr-only" data-testid="landing-ready">
          Landing ready
        </span>
      )}
      <header className="landing-header">
        <Link to="/" className="landing-brand" aria-label="Cipher home">
          <CipherMark />
          <span>Cipher</span>
        </Link>
        <nav aria-label="Website navigation">
          <a href="#features">Why Cipher</a>
          <a href="#your-space">Your space</a>
          <a href="#questions">FAQs</a>
        </nav>
        <div className="landing-account">
          <Link to="/login" className="landing-signin">
            Log in
          </Link>
          <Link to="/register" className="primary-button">
            Get started <ArrowUpRight size={16} />
          </Link>
        </div>
      </header>
      <main>
        <section className="landing-hero">
          <div className="hero-copy">
            <span className="landing-kicker">
              <span />A LITTLE LESS NOISE. A LOT MORE CONNECTION.
            </span>
            <h1>
              Good conversations
              <br />
              deserve a <span>better space.</span>
            </h1>
            <p>
              The everyday hellos. The big ideas. The people who get you.
              <br className="desktop-break" /> Bring them together in a place that feels like yours.
            </p>
            <div className="landing-hero-buttons">
              <Link to="/register" className="primary-button">
                Find your space <ArrowRight size={18} />
              </Link>
              <Link to="/chat" search={{ demo: true }} className="landing-demo-button">
                Explore the demo <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="landing-small-note">
              <LockKeyhole size={13} />
              Thoughtfully designed. Refreshingly simple.
            </div>
          </div>
          <div className="landing-preview-scene">
            <span className="scene-label">
              <Sparkles size={15} />A familiar feeling. A fresh perspective.
            </span>
            <ProductPreview />
            <div className="floating-note">
              <span className="floating-heart">
                <Heart size={19} />
              </span>
              <div>
                <strong>Less scrolling. More connecting.</strong>
                <span>Just you and your people.</span>
              </div>
            </div>
          </div>
          <div className="hero-bottom-line">
            <span>YOUR CONVERSATIONS. YOUR PRIVACY. YOUR SPACE.</span>
            <a href="#features">
              A closer look <ChevronDown size={15} />
            </a>
          </div>
        </section>
        <section className="landing-features" id="features">
          <div className="landing-section-heading">
            <span className="landing-kicker">MADE FOR THE WAY YOU CONNECT</span>
            <h2>
              Everything you need.
              <br />
              Nothing in the way.
            </h2>
            <p>
              Not another feed to keep up with.
              <br />
              Just a little room for the conversations that matter.
            </p>
          </div>
          <div className="landing-feature-grid">
            {[
              {
                icon: MessageCircle,
                title: "The little things, beautifully simple.",
                text: "Send a quick hello, reply to a thought, or say it with an emoji. Every conversation feels effortless.",
                label: "One-to-one conversations",
                className: "feature-blue",
              },
              {
                icon: UsersRound,
                title: "Your people. All together.",
                text: "From your project team to your weekend crew. Make a group, bring everyone in, and keep the good ideas flowing.",
                label: "Groups that feel like home",
                className: "feature-mint",
              },
              {
                icon: SlidersHorizontal,
                title: "A space that feels like you.",
                text: "Light or dark. Quiet or connected. Set your preferences and make a little corner of the internet your own.",
                label: "Your own way of connecting",
                className: "feature-purple",
              },
            ].map((f) => (
              <article key={f.title} className={`landing-feature ${f.className}`}>
                <div className="landing-feature-icon">
                  <f.icon size={25} />
                </div>
                <span>{f.label}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-space" id="your-space">
          <div className="space-art" aria-hidden="true">
            <div className="space-ring outer" />
            <div className="space-ring inner" />
            <div className="space-center">
              <CipherMark />
            </div>
            <span className="space-person person-one">
              <Avatar name="Alex Morgan" color="peach" />
            </span>
            <span className="space-person person-two">
              <Avatar name="Sarah Wilson" color="purple" />
            </span>
            <span className="space-person person-three">
              <Avatar name="Rahul Sharma" color="mint" />
            </span>
            <span className="space-person person-four">
              <Avatar name="Emily Johnson" color="rose" />
            </span>
            <span className="space-art-note">
              <Heart size={14} />
              Your kind of people.
            </span>
          </div>
          <div className="space-copy">
            <span className="landing-kicker">CONNECTION, WITHOUT THE CLUTTER</span>
            <h2>
              A little more intentional.
              <br />A lot more <span>you.</span>
            </h2>
            <p>
              Some things don't need an audience. Just a conversation. Cipher puts your people front
              and center, without feeds, followers, or distractions.
            </p>
            <div className="space-check">
              <ShieldCheck size={20} />
              <span>
                <strong>A privacy-first direction</strong>
                <small>Built around thoughtful choices and clear controls.</small>
              </span>
            </div>
            <div className="space-check">
              <Smile size={20} />
              <span>
                <strong>Familiar from the first hello</strong>
                <small>A calm, intuitive experience on screens big and small.</small>
              </span>
            </div>
            <Link to="/register" className="text-link">
              Make yourself at home <ArrowRight size={16} />
            </Link>
          </div>
        </section>
        <section className="landing-faq" id="questions">
          <div>
            <span className="landing-kicker">A FEW THINGS YOU MIGHT BE WONDERING</span>
            <h2>
              Good questions.
              <br />
              Straight answers.
            </h2>
          </div>
          <div className="faq-list">
            {[
              {
                q: "What is Cipher?",
                a: "Cipher is a Signal-inspired messaging application with real-time messaging, groups, contacts, receipts, and reactions. Note: it does not implement genuine end-to-end encryption.",
              },
              {
                q: "Can I try it before signing up?",
                a: "Absolutely. Choose “Explore the demo” to open a ready-to-use messenger. You can also try the demonstration login and sign-up experience.",
              },
              {
                q: "Are my messages encrypted?",
                a: "Not end-to-end. Messages are persisted on the Cipher server over standard transport, not using the Signal Protocol. Please treat this as an educational/SDE project.",
              },
              {
                q: "Will my conversations be saved?",
                a: "Messages and preferences stay in this browser session’s memory and reset when you refresh. No account is created on a server and no real phone verification takes place.",
              },
            ].map((item) => (
              <details key={item.q}>
                <summary>
                  {item.q}
                  <Plus size={18} />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="landing-cta">
          <div className="cta-decoration" aria-hidden="true">
            <MessageCircle size={105} />
          </div>
          <span className="landing-kicker">YOUR NEXT GOOD CONVERSATION STARTS HERE</span>
          <h2>Make room for your people.</h2>
          <p>A little hello can go a long way.</p>
          <Link to="/register" className="primary-button">
            Get started with Cipher <ArrowRight size={17} />
          </Link>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="footer-top">
          <Link to="/" className="landing-brand">
            <CipherMark small />
            <span>Cipher</span>
          </Link>
          <span>Your conversations. Your privacy. Your space.</span>
          <Link to="/login">
            Log in <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Cipher. Made for meaningful connection.</span>
          <span>Frontend demo · No real encryption or authentication</span>
        </div>
      </footer>
    </div>
  );
}
function ProductPreview() {
  const { data } = useCipher();
  const conversation = data.conversations.find((c) => c.id === "c0");
  const messages = data.messages.filter((m) => m.conversationId === "c0").slice(6, 11);
  return (
    <div className="product-preview" aria-label="Cipher messaging interface preview">
      <div className="preview-topbar">
        <span>
          <i />
          <i />
          <i />
        </span>
        <span>Cipher</span>
        <LockKeyhole size={10} />
      </div>
      <div className="preview-content">
        <div className="preview-rail">
          <CipherMark small />
          <MessageSquare size={18} />
          <Users size={17} />
          <Settings size={17} />
          <Avatar name={data.user.name} size="tiny" />
        </div>
        <div className="preview-conversations">
          <div className="preview-list-heading">
            Chats <Plus size={15} />
          </div>
          <div className="preview-search">
            <Search size={11} />
            Search conversations
          </div>
          <div className="preview-filters">
            <span>All</span>
            <span>Unread</span>
            <span>Groups</span>
          </div>
          {data.conversations.slice(0, 5).map((c) => (
            <div key={c.id} className={`preview-contact ${c.id === "c0" ? "selected" : ""}`}>
              <Avatar name={c.name} color={c.color} size="tiny" />
              <div>
                <strong>{c.name}</strong>
                <small>{c.lastMessage}</small>
              </div>
              {c.unreadCount > 0 && <i>{c.unreadCount}</i>}
            </div>
          ))}
        </div>
        <div className="preview-chat">
          <div className="preview-chat-header">
            <Avatar name={conversation?.name ?? "Alex Morgan"} color="peach" size="tiny" />
            <div>
              <strong>{conversation?.name}</strong>
              <span>Online</span>
            </div>
            <InfoPreview />
          </div>
          <div className="preview-messages">
            <span className="preview-date">Today</span>
            {messages.map((m) => (
              <div key={m.id} className={`preview-bubble ${m.senderId === "me" ? "sent" : ""}`}>
                <p>{m.content}</p>
                <span>
                  10:{m.createdAt.slice(14, 16)} {m.senderId === "me" && <CheckCheck size={10} />}
                </span>
              </div>
            ))}
            <span className="preview-reaction">❤️ 1</span>
          </div>
          <div className="preview-composer">
            <Plus size={14} />
            <span>Message Alex…</span>
            <Smile size={14} />
            <i>
              <Send size={12} />
            </i>
          </div>
        </div>
      </div>
    </div>
  );
}
function InfoPreview() {
  return (
    <span className="preview-header-info">
      <MessageCircle size={13} />
      <Search size={13} />
    </span>
  );
}
