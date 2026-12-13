import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { useEffect } from "react";
import { Messenger } from "@/components/cipher/messenger";
import { useCipher } from "@/contexts/cipher";

export const Route = createFileRoute("/chat")({
  validateSearch: z.object({
    chat: z.string().optional(),
    q: z.string().optional(),
    filter: z.string().optional(),
    archived: z.boolean().optional(),
    group: z.boolean().optional(),
    demo: z.boolean().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Cipher — Your conversations. Your space." },
      {
        name: "description",
        content:
          "A thoughtful, privacy-focused messaging interface powered by Cipher.",
      },
      { property: "og:title", content: "Cipher — Your conversations. Your space." },
      {
        property: "og:description",
        content: "Your conversations. Your privacy. Your space.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { session, enterDemoMode } = useCipher();

  useEffect(() => {
    if (search.demo && session !== "demo") {
      enterDemoMode();
    } else if (search.demo) {
      enterDemoMode();
    }
  }, [search.demo, enterDemoMode]);

  useEffect(() => {
    if (search.chat === undefined && window.matchMedia("(max-width: 700px)").matches)
      void navigate({ to: ".", search: (prev) => ({ ...prev, chat: "" }), replace: true });
  }, [search.chat, navigate]);

  const fallbackChat = session === "demo" ? "c0" : undefined;

  return (
    <Messenger
      selectedId={
        search.chat === "" || (search.archived && !search.chat)
          ? undefined
          : (search.chat ?? fallbackChat)
      }
      query={search.q ?? ""}
      filter={
        ["All", "Unread", "Groups"].includes(search.filter ?? "") ? (search.filter ?? "All") : "All"
      }
      archived={search.archived ?? false}
      group={search.group ?? false}
      update={(patch) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }) })}
    />
  );
}
