import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, runTransaction } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCPEGp0ub5sUeRSHlcZuctNU9ieJmDwceo",
  authDomain: "astrovaanii-ai.firebaseapp.com",
  projectId: "astrovaanii-ai",
  storageBucket: "astrovaanii-ai.firebasestorage.app",
  messagingSenderId: "244796939843",
  appId: "1:244796939843:web:b7c143d15dea8fe7a47ef6",
  measurementId: "G-WM1T1W6YFJ",
};

const firebaseApp = initializeApp(firebaseConfig, "server-voice-end");
const db = getFirestore(firebaseApp);

function emailToDocId(email: string) {
  return email.replace(/\./g, ",");
}

async function handleEnd(request: Request) {
  const data = (await request.json()) as {
    email?: string;
    sessionDuration?: number;
  };
  const { email, sessionDuration } = data;

  if (!email) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const userRef = doc(db, "Users", emailToDocId(email));

  try {
    // Settle the final partial billing interval and release the active session.
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(userRef);
      if (!snapshot.exists()) return;
      const user = snapshot.data();
      const lastChargedAt = Number(user.voiceLastChargedAt || 0);
      const elapsedMs = lastChargedAt ? Math.max(0, Date.now() - lastChargedAt) : 0;
      const due = (elapsedMs / 60_000) * 2.5;
      const balance = Math.max(0, Number(user.questionsRemaining || 0) - due);
      transaction.update(userRef, {
        questionsRemaining: Math.round(balance * 10_000) / 10_000,
        activeVoiceSessions: Math.max(0, Number(user.activeVoiceSessions || 0) - 1),
        voiceSessionStartedAt: null,
        voiceLastChargedAt: null,
      });
    });

    // Optionally track session duration
    if (sessionDuration && sessionDuration > 0) {
      // You could store this in a separate collection for analytics
      console.log(`Voice session ended for ${email}, duration: ${sessionDuration}ms`);
    }

    return new Response(
      JSON.stringify({ success: true }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    console.error("Voice end cleanup failed:", err);
    return new Response(
      JSON.stringify({ error: "CLEANUP_FAILED" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}

export const Route = createFileRoute("/api/voice/end")({
  server: {
    handlers: {
      POST: async ({ request }) => handleEnd(request),
    },
  },
});
