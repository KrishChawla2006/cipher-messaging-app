import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "@/components/cipher/landing";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cipher — A little less noise. A lot more connection." },
      {
        name: "description",
        content:
          "Meet Cipher, a thoughtful space for your everyday conversations. Explore messaging, groups, and a space that feels like you.",
      },
      { property: "og:title", content: "Cipher — Your conversations. Your privacy. Your space." },
      {
        property: "og:description",
        content: "A little less noise. A lot more connection. Explore the Cipher messaging demo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});
