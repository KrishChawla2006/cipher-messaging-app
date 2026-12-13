import { createFileRoute } from "@tanstack/react-router";
import { Onboarding } from "@/components/cipher/onboarding";
export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Set up your profile — Cipher" },
      {
        name: "description",
        content:
          "Set up your profile in the Cipher frontend demonstration. No real authentication is performed.",
      },
      { property: "og:title", content: "Set up your profile — Cipher" },
      { property: "og:description", content: "Explore the Cipher local demonstration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  return <Onboarding mode="profile" />;
}
