import { createFileRoute } from "@tanstack/react-router";
import { Onboarding } from "@/components/cipher/onboarding";
export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — Cipher" },
      {
        name: "description",
        content:
          "Sign in in the Cipher frontend demonstration. No real authentication is performed.",
      },
      { property: "og:title", content: "Sign in — Cipher" },
      { property: "og:description", content: "Explore the Cipher local demonstration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <Onboarding mode="login" />;
}
