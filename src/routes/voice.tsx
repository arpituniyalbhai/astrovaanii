import { createFileRoute } from "@tanstack/react-router";
import { VoicePage } from "@/components/VoicePage";

export const Route = createFileRoute("/voice")({
  head: () => ({
    meta: [
      { title: "Voice Conversation with Vaanii AI — AstroVaanii" },
      { name: "description", content: "Speak directly with your AI astrologer for real-time Vedic readings." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: VoicePage,
  client: true,
});
