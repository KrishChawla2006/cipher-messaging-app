import type { ReactNode } from "react";
import { X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
export function CipherMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`cipher-mark ${small ? "small" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <path d="M28 11a12 12 0 1 0 0 18" />
        <path d="M20 17h9M20 23h6" />
      </svg>
    </span>
  );
}
export function Avatar({
  name,
  color = "blue",
  online = false,
  size = "",
}: {
  name: string;
  color?: string;
  online?: boolean;
  size?: string;
}) {
  return (
    <span className={`avatar avatar-${color} ${size}`}>
      <span>
        {name
          .split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("")}
      </span>
      {online && <i className="online-dot" />}
    </span>
  );
}
export function IconButton({
  label,
  children,
  onClick,
  active = false,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${active ? "active" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal-card">
          <div className="modal-header">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close dialog">
                <X size={20} />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Manage {title.toLowerCase()} in this local demonstration.
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
