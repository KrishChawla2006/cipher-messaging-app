import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Contacts } from "@/components/cipher/contacts";
export const Route = createFileRoute("/contacts")({
  validateSearch: z.object({ q: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Contacts — Cipher" },
      {
        name: "description",
        content: "Your people, all in one place. Manage contacts in the Cipher demo.",
      },
      { property: "og:title", content: "Contacts — Cipher" },
      { property: "og:description", content: "Your people, all in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <Contacts query={q ?? ""} onQuery={(q) => void navigate({ to: ".", search: { q } })} />;
}
