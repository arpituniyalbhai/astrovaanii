import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { initializeApp } from "firebase/app";
import { doc, getFirestore, runTransaction } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCPEGp0ub5sUeRSHlcZuctNU9ieJmDwceo",
  authDomain: "astrovaanii-ai.firebaseapp.com",
  projectId: "astrovaanii-ai",
  storageBucket: "astrovaanii-ai.firebasestorage.app",
  messagingSenderId: "244796939843",
  appId: "1:244796939843:web:b7c143d15dea8fe7a47ef6",
  measurementId: "G-WM1T1W6YFJ",
};

const db = getFirestore(initializeApp(firebaseConfig, "server-voice-charge"));
const CREDITS_PER_MINUTE = 2.5;

async function handleCharge(request: Request) {
  const email = new URL(request.url).searchParams.get("email")?.trim();
  if (!email) return Response.json({ error: "Authentication required" }, { status: 401 });

  try {
    const result = await runTransaction(db, async (transaction) => {
      const userRef = doc(db, "Users", email.replace(/\./g, ","));
      const snapshot = await transaction.get(userRef);
      if (!snapshot.exists()) throw new Error("USER_NOT_FOUND");
      const data = snapshot.data();
      const lastChargedAt = Number(data.voiceLastChargedAt || 0);
      if (!lastChargedAt || !data.activeVoiceSessions) throw new Error("NO_ACTIVE_SESSION");

      const now = Date.now();
      const elapsedMs = Math.max(0, now - lastChargedAt);
      const charge = Math.round((elapsedMs / 60_000) * CREDITS_PER_MINUTE * 10_000) / 10_000;
      const remaining = Math.max(0, Number(data.questionsRemaining || 0));
      const charged = Math.min(remaining, charge);
      const balance = Math.max(0, Math.round((remaining - charged) * 10_000) / 10_000);
      transaction.update(userRef, {
        questionsRemaining: balance,
        voiceLastChargedAt: now,
      });
      return { questionsRemaining: balance, exhausted: balance <= 0 };
    });
    return Response.json(result, { status: result.exhausted ? 402 : 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to charge voice credits";
    return Response.json({ error: message }, { status: message === "NO_ACTIVE_SESSION" ? 409 : 500 });
  }
}

export const Route = createFileRoute("/api/voice/charge")({
  server: { handlers: { POST: ({ request }) => handleCharge(request) } },
});
