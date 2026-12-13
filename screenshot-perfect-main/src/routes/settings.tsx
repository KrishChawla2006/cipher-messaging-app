import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SettingsPage } from "@/components/cipher/settings";
export const Route = createFileRoute("/settings")({
  validateSearch: z.object({ section: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Settings — Cipher" },
      {
        name: "description",
        content: "Make Cipher your own. Profile, appearance, and privacy preferences.",
      },
      { property: "og:title", content: "Settings — Cipher" },
      { property: "og:description", content: "A space that is yours." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { section } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SettingsPage
      section={section ?? "profile"}
      onSection={(section) => void navigate({ to: ".", search: { section } })}
    />
  );
}
