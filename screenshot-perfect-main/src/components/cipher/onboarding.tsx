import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, ShieldCheck, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { cipherService } from "@/services/cipher";
import { useCipher } from "@/contexts/cipher";
import { Avatar, CipherMark } from "./shared";

const loginSchema = z.object({
  username: z.string().min(3, "Enter a username or phone number."),
  password: z.string().min(6, "Use at least 6 characters."),
});

const registrationSchema = z
  .object({
    name: z.string().min(2, "Please enter your display name."),
    username: z.string().min(3, "Use at least 3 characters."),
    phone: z.string().regex(/^\+?[\d\s()-]{7,}$/, "Please enter a valid phone number."),
    password: z.string().min(8, "Use at least 8 characters."),
    confirm: z.string(),
    terms: z.literal(true, { error: "Accept the terms to continue." }),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords must match.", path: ["confirm"] });

export function Onboarding({ mode }: { mode: "login" | "register" | "verify" | "profile" }) {
  const { data, setData, hydrateFromApi, enterDemoMode } = useCipher();
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const [otp, setOtp] = useState("");
  const [avatarColor, setAvatarColor] = useState(data.user.color || "blue");
  const [name, setName] = useState(data.user.name);
  const [username, setUsername] = useState(data.user.username);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (data.user.name) setName(data.user.name);
    if (data.user.username) setUsername(data.user.username);
    if (data.user.color) setAvatarColor(data.user.color);
  }, [data.user.name, data.user.username, data.user.color]);

  const login = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const registration = useForm<z.infer<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
  });

  const titles = {
    login: "Welcome back.",
    register: "A little more connection.",
    verify: "One small step.",
    profile: "Make yourself at home.",
  };

  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Link to="/" className="auth-brand">
          <CipherMark />
          <span>Cipher</span>
        </Link>
        <div className="auth-story-content">
          <div className="auth-orbit">
            <CipherMark />
            <i />
            <i />
            <i />
          </div>
          <span className="eyebrow">LESS NOISE. MORE CONNECTION.</span>
          <h1>
            Your conversations.
            <br />
            Your privacy.
            <br />
            Your space.
          </h1>
          <p>
            A thoughtful place to connect with the people
            <br />
            who make your everyday a little better.
          </p>
        </div>
        <span className="auth-story-footer">
          <LockKeyhole size={15} />
          Designed with privacy in mind.
        </span>
      </aside>
      <main className="auth-main">
        <Link
          to="/chat"
          search={{ demo: true }}
          onClick={() => enterDemoMode()}
          className="auth-demo-link"
        >
          Explore the demo <ArrowRight size={16} />
        </Link>
        <div className="auth-form">
          <span className="demo-pill">CIPHER MESSAGING</span>
          <h1>{titles[mode]}</h1>
          <p>
            {mode === "login"
              ? "Step into your own little corner of the internet."
              : mode === "register"
                ? "Your next good conversation starts here."
                : mode === "verify"
                  ? "Development verification step. No SMS has been sent."
                  : "Let your people know it’s you."}
          </p>
          {mode === "login" && (
            <form
              onSubmit={login.handleSubmit(async (v) => {
                try {
                  await cipherService.login(v.username, v.password);
                  await hydrateFromApi();
                  void navigate({ to: "/chat" });
                  toast.success("Signed in");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Unable to sign in");
                }
              })}
            >
              <label className="field-label">
                Username or phone number
                <input placeholder="jamie.parker" {...login.register("username")} />
                {login.formState.errors.username && (
                  <small className="form-error">{login.formState.errors.username.message}</small>
                )}
              </label>
              <label className="field-label">
                Password
                <div className="password-field">
                  <input
                    type={show ? "text" : "password"}
                    placeholder="At least 6 characters"
                    {...login.register("password")}
                  />
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {login.formState.errors.password && (
                  <small className="form-error">{login.formState.errors.password.message}</small>
                )}
              </label>
              <label className="checkbox-label">
                <input type="checkbox" defaultChecked />
                Keep session on this browser
              </label>
              <button className="primary-button full" disabled={login.formState.isSubmitting}>
                {login.formState.isSubmitting ? "Signing in..." : "Sign in"}{" "}
                <ArrowRight size={17} />
              </button>
              <div className="auth-switch">
                New around here? <Link to="/register">Create an account</Link>
              </div>
            </form>
          )}
          {mode === "register" && (
            <form
              onSubmit={registration.handleSubmit(async (v) => {
                try {
                  await cipherService.register(
                    { name: v.name, username: v.username, phone: v.phone, color: avatarColor },
                    v.password,
                  );
                  await hydrateFromApi();
                  toast.success("Account created");
                  void navigate({ to: "/verify" });
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Unable to create account");
                }
              })}
            >
              <div className="register-avatar">
                <Avatar name={registration.watch("name") || "Your Avatar"} color={avatarColor} />
                <button
                  className="text-link"
                  type="button"
                  onClick={() => {
                    const palette = ["blue", "purple", "mint", "peach", "rose"];
                    const next = palette[(palette.indexOf(avatarColor) + 1) % palette.length] ?? "blue";
                    setAvatarColor(next);
                  }}
                >
                  Choose avatar color
                </button>
              </div>
              {(
                [
                  { key: "name", label: "Display name", placeholder: "Your name" },
                  { key: "username", label: "Username", placeholder: "your.username" },
                  { key: "phone", label: "Phone number", placeholder: "+1 415 555 0123" },
                  { key: "password", label: "Password", placeholder: "At least 8 characters" },
                  {
                    key: "confirm",
                    label: "Confirm password",
                    placeholder: "Enter your password again",
                  },
                ] as const
              ).map((f) => (
                <label className="field-label compact" key={f.key}>
                  {f.label}
                  <input
                    type={f.key === "password" || f.key === "confirm" ? "password" : "text"}
                    placeholder={f.placeholder}
                    {...registration.register(f.key)}
                  />
                  {registration.formState.errors[f.key] && (
                    <small className="form-error">
                      {registration.formState.errors[f.key]?.message}
                    </small>
                  )}
                </label>
              ))}
              <label className="checkbox-label">
                <input type="checkbox" {...registration.register("terms")} />I understand Cipher is
                Signal-inspired and does not implement genuine E2E encryption.
              </label>
              {registration.formState.errors.terms && (
                <p className="form-error">{registration.formState.errors.terms.message}</p>
              )}
              <button
                className="primary-button full"
                disabled={registration.formState.isSubmitting}
              >
                {registration.formState.isSubmitting ? "Creating account..." : "Create account"}{" "}
                <ArrowRight size={17} />
              </button>
              <div className="auth-switch">
                Already have an account? <Link to="/login">Sign in</Link>
              </div>
            </form>
          )}
          {mode === "verify" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                try {
                  await cipherService.verify(otp);
                  void navigate({ to: "/profile" });
                } catch (err) {
                  toast.error(
                    err instanceof Error ? err.message : "Use the demonstration code 123456.",
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="settings-callout">
                <ShieldCheck size={24} />
                <div>
                  <strong>Development code: 123456</strong>
                  <p>No real SMS is sent in development mode.</p>
                </div>
              </div>
              <label className="field-label">
                Six-digit code
                <input
                  className="otp-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                />
              </label>
              <button className="primary-button full" disabled={otp.length !== 6 || submitting}>
                {submitting ? "Verifying..." : "Continue"} <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="text-link resend"
                onClick={() => toast.info("Your development verification code is 123456. No SMS is sent.")}
              >
                Show dev code
              </button>
            </form>
          )}
          {mode === "profile" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!name.trim() || username.trim().length < 3) return;
                setSubmitting(true);
                try {
                  const user = await cipherService.updateProfile({
                    name: name.trim(),
                    username: username.trim(),
                    color: avatarColor,
                  });
                  setData((d) => ({ ...d, user }));
                  void navigate({ to: "/chat" });
                  toast.success("Welcome to your space");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Could not save profile");
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="avatar-choices">
                {["blue", "purple", "mint", "peach"].map((color) => (
                  <button
                    type="button"
                    key={color}
                    aria-label={`Choose ${color} avatar`}
                    className={avatarColor === color ? "selected" : ""}
                    onClick={() => {
                      setAvatarColor(color);
                      setData((d) => ({ ...d, user: { ...d.user, color } }));
                    }}
                  >
                    <Avatar name={name || "You"} color={color} />
                  </button>
                ))}
              </div>
              <label className="field-label">
                Display name
                <input required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field-label">
                Username
                <input
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
              <button className="primary-button full" disabled={submitting}>
                {submitting ? "Saving..." : "Continue to Cipher"} <ArrowRight size={17} />
              </button>
            </form>
          )}
          <div className="auth-disclaimer">
            <LockKeyhole size={14} />
            <span>
              Signal-inspired messaging app. Accounts &amp; messages are stored in SQLite; genuine
              end-to-end encryption is not implemented.
            </span>
          </div>
        </div>
        <span className="auth-copyright">© 2026 Cipher. A space for good conversations.</span>
      </main>
    </div>
  );
}
