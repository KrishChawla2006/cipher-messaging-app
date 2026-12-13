import { createFileRoute } from "@tanstack/react-router";
import { Onboarding } from "@/components/cipher/onboarding";
export const Route = createFileRoute("/verify")({
  head: () => ({
    meta: [
      { title: "Demo verification — Cipher" },
      {
        name: "description",
        content:
          "Demo verification in the Cipher frontend demonstration. No real authentication is performed.",
      },
      { property: "og:title", content: "Demo verification — Cipher" },
      { property: "og:description", content: "Explore the Cipher local demonstration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <Onboarding mode="verify" />;
}
