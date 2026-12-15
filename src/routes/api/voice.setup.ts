import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, runTransaction, increment } from "firebase/firestore";
import { gateway } from "@ai-sdk/gateway";

const firebaseConfig = {
  apiKey: "AIzaSyCPEGp0ub5sUeRSHlcZuctNU9ieJmDwceo",
  authDomain: "astrovaanii-ai.firebaseapp.com",
  projectId: "astrovaanii-ai",
  storageBucket: "astrovaanii-ai.firebasestorage.app",
  messagingSenderId: "244796939843",
  appId: "1:244796939843:web:b7c143d15dea8fe7a47ef6",
  measurementId: "G-WM1T1W6YFJ",
};

const firebaseApp = initializeApp(firebaseConfig, "server-voice");
const db = getFirestore(firebaseApp);

function emailToDocId(email: string) {
  return email.replace(/\./g, ",");
}

const MAX_CONCURRENT_SESSIONS = 1;
const STARTER_VOICE_CREDITS = 2;

async function handleSetup(request: Request) {
  const email = new URL(request.url).searchParams.get("email")?.trim();
  const isFree = false;

  if (!email) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const apiKey = process.env.AI_GATEWAY_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({
      error: "VOICE_NOT_CONFIGURED",
      message: "Voice conversations are not configured on this server. Set AI_GATEWAY_API_KEY and restart the dev server.",
    }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  let userRef: ReturnType<typeof doc> | null = null;

  if (!isFree) {
    userRef = doc(db, "Users", emailToDocId(email));

    try {
      const result = await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef!);
        if (!snap.exists()) {
          throw new Error("USER_NOT_FOUND");
        }
        const data = snap.data();
        let remaining = Number(data.questionsRemaining ?? 0);
        const grantStarter = data.voiceStarterCreditsGranted !== true;
        if (grantStarter) remaining += STARTER_VOICE_CREDITS;
        if (remaining <= 0) {
          return { allowed: false, remaining: 0 };
        }

        // Check for concurrent voice sessions
        const activeVoiceSessions = data.activeVoiceSessions ?? 0;
        if (activeVoiceSessions >= MAX_CONCURRENT_SESSIONS) {
          return { allowed: false, remaining, reason: "MAX_CONCURRENT_SESSIONS" };
        }

        transaction.update(userRef!, {
          questionsRemaining: grantStarter ? remaining : increment(0),
          activeVoiceSessions: increment(1),
          voiceStarterCreditsGranted: true,
          voiceSessionStartedAt: Date.now(),
          voiceLastChargedAt: Date.now(),
        });
        return { allowed: true, remaining };
      });
      if (!result.allowed) {
        if (result.reason === "MAX_CONCURRENT_SESSIONS") {
          return new Response(
            JSON.stringify({
              error: "MAX_CONCURRENT_SESSIONS",
              message: "You already have an active voice session. Please end it before starting a new one.",
            }),
            {
              status: 409,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        return new Response(
          JSON.stringify({
            error: "NO_CREDITS",
            remaining: 0,
            message: "You've run out of credits. Please purchase more to continue your voice readings with Vaanii.",
          }),
          {
            status: 402,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      if (message === "USER_NOT_FOUND") {
        return new Response(
          JSON.stringify({
            error: "USER_NOT_FOUND",
            message: "User profile not found. Please complete onboarding first.",
          }),
          {
            status: 404,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      console.error("Voice setup transaction failed:", err);
      return new Response(
        JSON.stringify({
          error: "SETUP_FAILED",
          message: "Unable to verify credits. Please try again.",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
  }

  try {
    // Generate a short-lived realtime token using Vercel AI Gateway
    const tokenResponse = await gateway.experimental_realtime.getToken({
      apiKey,
      model: "google/gemini-3.8-live",
    });
    return Response.json(tokenResponse);
  } catch (err) {
    console.error("Gateway token generation failed:", err);
    // Refund credit on token generation failure
    if (userRef) {
      try {
        await userRef.update({ 
          questionsRemaining: increment(1),
          activeVoiceSessions: increment(-1),
          voiceSessionStartedAt: null,
          voiceLastChargedAt: null,
        });
      } catch {
        /* non-critical */
      }
    }
    return new Response(
      JSON.stringify({
        error: "TOKEN_GENERATION_FAILED",
        message: err instanceof Error ? `Unable to create voice session: ${err.message}` : "Unable to create voice session. Please try again.",
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}

export const Route = createFileRoute("/api/voice/setup")({
  server: {
    handlers: {
      POST: async ({ request }) => handleSetup(request),
    },
  },
});
