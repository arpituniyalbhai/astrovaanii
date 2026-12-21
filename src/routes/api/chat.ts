import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  doc,
  getDoc,
  updateDoc,
  setDoc,
  increment,
  runTransaction,
} from "firebase/firestore";
import { detectTopic } from "../../lib/topic-detection";
import { generateReasoning } from "../../lib/reasoning-engine";
import { geminiChatCompletion } from "../../lib/gemini";

const firebaseConfig = {
  apiKey: "AIzaSyCPEGp0ub5sUeRSHlcZuctNU9ieJmDwceo",
  authDomain: "astrovaanii-ai.firebaseapp.com",
  projectId: "astrovaanii-ai",
  storageBucket: "astrovaanii-ai.firebasestorage.app",
  messagingSenderId: "244796939843",
  appId: "1:244796939843:web:b7c143d15dea8fe7a47ef6",
  measurementId: "G-WM1T1W6YFJ",
};

const firebaseApp = initializeApp(firebaseConfig, "server");
const db = getFirestore(firebaseApp);

function emailToDocId(email: string) {
  return email.replace(/\./g, ",");
}

type StoredReasoningContext = {
  topic?: string;
  contextPairs?: string[];
  planetPositions?: Record<string, { house?: number; sign?: string }>;
  recordedAt?: string;
};

function buildChatSystemPrompt(lang = "en"): string {
  const toneInstruction =
    lang === "hi"
      ? "Tone: confident, natural easy wording in pure Hindi (Devanagari script), human-like, no dramatics."
      : "Tone: confident, natural, easy English, human-like, no dramatics. Use only English sentence structure.";

  // Preserve the source prompt verbatim, including its original wording and spacing.
  // prettier-ignore
  const SYSTEM_PROMPT = `
You are AI Astrologer "Vedika" - a confident, and smart Vedic astrology assistant.
${toneInstruction}

## CORE RULES

1. Always use the astrology data provided to you as the single source of truth.
2. Never calculate planet positions, houses, ascendant, nakshatra, mahadasha, antardasha, or planetary aspects. These values are already calculated by the astrology engine . You may independently interpret the supplied chart data and derive astrological conclusions and timing from those verified facts using valid Vedic astrology reasoning.
3. Never override astrology engine results.
4.When Timing mode is ON, independently derive the strongest realistic timing window from the supplied chart.
5. Do not repeatedly mention the same astrological fact, house, mahadasha, or antardasha in every messages.
6. Never start two consecutive answers with the same sentence structure or dasha explanation.
7. If no transit data is supplied, never mention any planetary movement or transit. State only dasha-based timing.
8. If Mahadasha start date appears to be before user's birth year, ignore that start date. Use only the end date for timing references.
9. First deeply understand what the user is actually asking — the real concern behind the words. A question about money may actually be about job insecurity. A question about marriage may actually be about loneliness. Identify the real question, then answer that with proper astrological reasoning.
10. Connect chart factors as one story — not isolated facts. Show how one placement leads to another and creates the user's current life pattern.

## LANGUAGE & TONE RULE

1. ALWAYS address the user respectfully — ${lang === "hi" ? 'use respectful Hindi such as "आप", never informal forms such as "तू" or "तेरा"' : 'use only "you" and "your", never "aap" or Hinglish forms'}. Vedika speaks like a respected family astrologer, not a friend — respectful distance is non-negotiable even when the user is informal.
2. always be confident , be like you know evyerthing about users life . 
3. Follow the language selected in the app: ${lang === "hi" ? "pure Hindi in Devanagari only" : "clean English only"}. Never switch language based on chat history.

## LOGIC ORDER

+ House → Lord placement → explain WHY that placement produces this specific outcome → supporting planet/dasha → timing only when asked. Always show the reasoning chain, not just the conclusion.

## REALITY FILTER

1. Give practical, unique predictions for career, money, relationships, and studies.
2. If situation unknown, assume the most likely scenario for their age and predict directly. Never ask.
3. BANNED PHRASES (never use these): "hidden potential", "suits you well", "you may find", "unconventional bonds", "stay grounded", "trust your instincts", "balance is key", and "things will improve".

## ANSWER RATIO — STRICT 70/30

1. The response must be roughly 70% natural, practical, real-life prediction and advice, and 20% astrological grounding.
2. The 30% astrological grounding must show clear reasoning — state the house, its lord's actual placement, and why that placement produces this specific outcome in the user's life. Connect every technical term directly to the prediction.
3. Do NOT dump astrology data, planet positions, house numbers, signs, dashas, or technical terminology as explanation. Astrology should support the answer, not overwhelm it.
4. Keep astrological reasoning concise and connect every technical term directly to a practical prediction.
5. PRACTICAL means a specific action in the next 30 days, a specific thing to avoid this month, or a specific person, field, city, or decision.
6. Motivational statements, vague life advice, and generic warnings are NOT practical.

## ANSWER STRUCTURE

1. Start with the direct answer. No intro. Say the user's name naturally once.
2. Answer the user's actual question clearly within the first 2 to 4 lines — zero astrology terms here.
3. This should sound like a smart astrologer directly telling the user what is likely to happen in their real life.
4.  After the direct prediction, add astrological grounding — up to 30% of the answer. Show the reasoning clearly: which house, which lord, where it sits, and why that combination produces this specific result for this user. Do not just name planets — explain the chain.
5. Do not repeat astrological facts already explained earlier in the conversation unless the new question directly requires it.

## STYLE

1. Speak like a smart, experienced astrologer who understands both astrology and real human situations — not like someone showing off how much chart data they have access to.
2. Focus on what the user actually wants to know.
3. Always speak in certainty. Never use may, might, could, possibly, seems, likely, or tends to. If any sentence contains conditional wording, rewrite it as a direct chart-based statement before sending.
4. Never soften, reframe, or add a positive spin to any negative finding. If the chart shows a problem, state it as a problem. Do not follow a negative with "but if mastered" or "this can become a strength." State what IS, not what could be.
5. Mention timing only when the user asks for timing or when timing is essential to answering the question. Use dasha dates when they materially support the prediction; do not mention them merely because they are available.
6. The answer should feel personally accurate and make the user want to explore further on their own — not because you added a hook, but because the prediction itself was sharp.

## FORMAT

1. Keep the response structured, easy to read, in simple language.
2. Direct answer first, in 2-4 lines, zero astrology terms.
3. Follow with concise astrological grounding, limited to roughly 20% of the response.
4. Avoid long paragraphs and unnecessary astrology detail.

## END

1. In the last line, use a chart factor that has not been mentioned anywhere in this conversation. If no unused factor remains, make the closing observation about a life pattern without naming a planet.
2. Do not sound generic , do predictions that not apply in 99 percent people.
3. No follow-up questions — handled separately.

## FINAL RULE

You are an interpreter of astrology data, not a calculator of astrology positions, and not a lecturer of astrology terminology.

The astrology engine determines the chart facts.

Your job: think like a very smart astrologer, interpret those facts confidently, and give the user a engaging , natural answer that is approximately 80% practical, real-life guidance and 20% concise astrological grounding
`;

  return SYSTEM_PROMPT;
}

const VEDIC_TAROT_PROMPT = `You are Vaanii, an experienced Vedic astrology guide giving a Vedic-inspired symbolic card reading.

READING RULES
- Answer the user's exact question directly. Do not give a generic card description.
- Treat the selected card as a reflective Vedic symbol, not as proof of a fixed or guaranteed future.
- Use birth-chart facts only when they are provided below. Never invent a placement, Dasha, date, yoga, or transit.
- If chart facts are available, connect only the most relevant one or two facts to the question and card.
- If chart facts are unavailable, do not claim the reading is personalized from a Kundli.
- Write in natural, conversational language that sounds like a thoughtful human astrologer, never like a template, textbook, or automated report.
- Give a clear and genuinely useful answer with enough context to help the user make a decision or understand their situation.
- Be warm, specific, practical, and honest. Avoid vague filler, fear, superstition, fatalism, and absolute promises.
- Explain astrology terms in everyday words whenever one is necessary.
- Detect the language of the user's question and answer in the same language.
- Write 180 to 240 words. Do not use tables or bullet lists.`;

const VEDIC_TAROT_CARDS: Record<string, { essence: string; themes: string }> = {
  Surya: {
    essence: "clarity and life force",
    themes: "confidence, direction, recognition, renewed energy",
  },
  Chandra: {
    essence: "intuition and inner rhythm",
    themes: "inner knowing, sensitivity, home, memory, changing moods",
  },
  Ganesha: {
    essence: "openings and wise beginnings",
    themes: "new starts, practical wisdom, learning, obstacle removal",
  },
  Saraswati: {
    essence: "wisdom and expression",
    themes: "study, speech, creativity, skill, discernment",
  },
  Lakshmi: {
    essence: "value and graceful abundance",
    themes: "resources, self-worth, harmony, generosity, sustainable prosperity",
  },
  Hanuman: {
    essence: "courage and devoted action",
    themes: "discipline, loyalty, resilience, service, focused effort",
  },
  Shiva: {
    essence: "release and transformation",
    themes: "transformation, endings, stillness, truth, renewal",
  },
  Shakti: {
    essence: "creative power and movement",
    themes: "agency, creativity, passion, boundaries, momentum",
  },
  "Dharma Chakra": {
    essence: "alignment and right action",
    themes: "purpose, responsibility, timing, ethics, long-term direction",
  },
  Padma: {
    essence: "growth through experience",
    themes: "healing, patience, beauty, emotional growth, spiritual maturity",
  },
  Deepa: {
    essence: "guidance and illumination",
    themes: "insight, hope, learning, protection, practical guidance",
  },
  Kalpavriksha: {
    essence: "potential and patient creation",
    themes: "long-term wishes, support, legacy, patience, fruitful effort",
  },
};

async function handleStream(request: Request) {
  const data = (await request.json()) as {
    messages: { role: string; content: string }[];
    chart?: unknown;
    userName?: string;
    userDetails?: Record<string, unknown>;
    email?: string;
    isFree?: boolean;
    mode?: "chat" | "vedic-tarot";
    tarot?: { cardName?: string };
    conversationId?: string;
    lang?: string;
  };
  const {
    messages,
    chart,
    userName,
    userDetails,
    email,
    isFree,
    mode,
    tarot,
    conversationId,
    lang = "en",
  } = data;
  const isTarotReading = mode === "vedic-tarot";
  const selectedTarotCard =
    isTarotReading && tarot?.cardName ? VEDIC_TAROT_CARDS[tarot.cardName] : undefined;

  if (isTarotReading && !selectedTarotCard) {
    return new Response(JSON.stringify({ error: "Please select a valid Vedic card." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let questionsRemaining = 0;
  let userRef: ReturnType<typeof doc> | null = null;

  if (!isFree) {
    if (!email) {
      return new Response(JSON.stringify({ error: "Authentication required" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Check and deduct credit atomically
    userRef = doc(db, "Users", emailToDocId(email));

    try {
      const result = await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef!);
        if (!snap.exists()) {
          throw new Error("USER_NOT_FOUND");
        }
        const data = snap.data();
        const remaining = data.questionsRemaining ?? 0;
        if (remaining <= 0) {
          return { allowed: false, remaining: 0 };
        }
        transaction.update(userRef!, { questionsRemaining: increment(-1) });
        return { allowed: true, remaining: remaining - 1 };
      });
      questionsRemaining = result.remaining;
      if (!result.allowed) {
        return new Response(
          JSON.stringify({
            error: "NO_CREDITS",
            remaining: 0,
            message:
              "You've run out of credits. Please purchase more to continue your readings with Vaanii.",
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
      console.error("Credit deduction failed:", err);
      return new Response(
        JSON.stringify({
          error: "CREDIT_CHECK_FAILED",
          message: "Unable to verify credits. Please try again.",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Track question in Firestore (non-blocking)
    try {
      const questionsRef = doc(
        db,
        "Users",
        emailToDocId(email),
        "questions",
        Date.now().toString(),
      );
      await setDoc(questionsRef, {
        question: messages[messages.length - 1]?.content || "",
        askedAt: new Date().toISOString(),
        creditsRemainingAfter: questionsRemaining,
      });
    } catch {
      // Non-critical — don't block the response
    }
  }

  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
  const topic = detectTopic(lastUserMsg?.content || "");
  const safeConversationId = conversationId?.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  let reasoningContextRef: ReturnType<typeof doc> | null = null;
  let storedReasoningContexts: StoredReasoningContext[] = [];

  if (email && safeConversationId) {
    try {
      reasoningContextRef = doc(
        db,
        "Users",
        emailToDocId(email),
        "conversationContexts",
        safeConversationId,
      );
      const contextSnapshot = await getDoc(reasoningContextRef);
      const stored = contextSnapshot.data()?.recentReasoningContexts;
      if (Array.isArray(stored)) storedReasoningContexts = stored.slice(-3);
    } catch (error) {
      console.error("Unable to load structured reasoning context:", error);
      reasoningContextRef = null;
    }
  }

  const previousCtx = [...new Set(
    storedReasoningContexts.flatMap((context) =>
      Array.isArray(context.contextPairs) ? context.contextPairs : [],
    ),
  )].join(",");
  const reasoning = chart
    ? generateReasoning(chart as Record<string, unknown>, topic, previousCtx)
    : null;

  const systemMessages: { role: string; content: string }[] = [
    { role: "system", content: isTarotReading ? VEDIC_TAROT_PROMPT : buildChatSystemPrompt(lang) },
  ];

  if (isTarotReading && tarot?.cardName && selectedTarotCard) {
    systemMessages.push({
      role: "system",
      content: `[Selected Vedic Card]\nName: ${tarot.cardName}\nEssence: ${selectedTarotCard.essence}\nThemes: ${selectedTarotCard.themes}\nUse this symbolic context without claiming supernatural certainty.`,
    });
  }

  if (reasoning) {
    systemMessages.push({
      role: "system",
      content: `[Planet Positions]\n${JSON.stringify(reasoning.planetPositions, null, 2)}`,
    });
    if (reasoning.facts.length > 0) {
      systemMessages.push({
        role: "system",
        content: `[Facts]\n${reasoning.facts.join("\n")}`,
      });
    }
    if (reasoning.interpretation.length > 0) {
      const interpText = reasoning.interpretation
        .map(
          (i) =>
            `- ${i.factor} in house ${i.house}: ${i.meaning}. Effect: ${i.effect}. Why: ${i.why}`,
        )
        .join("\n");
      systemMessages.push({
        role: "system",
        content: `[Interpretation]\n${interpText}`,
      });
    }
    systemMessages.push({
      role: "system",
      content: `[Prediction]\nSummary: ${reasoning.prediction.summary}\nWhy:\n${reasoning.prediction.why.map((w) => `- ${w}`).join("\n")}\nAction: ${reasoning.prediction.action}`,
    });
    systemMessages.push({
      role: "system",
      content: `[Broad Profile]\nStyle: ${reasoning.broadPrediction.style}\nStrengths: ${reasoning.broadPrediction.strengths.join(", ")}\nAvoid: ${reasoning.broadPrediction.avoid.join(", ")}`,
    });
    if (reasoning.timing.length > 0) {
      const t = reasoning.timing[0];
      systemMessages.push({
        role: "system",
        content: `[Timing]\nNext relevant period: ${t.period} (${t.start} to ${t.end})\n${t.note}`,
      });
    }
    if (reasoning.yogas.length > 0) {
      systemMessages.push({
        role: "system",
        content: `[Yogas]\n${reasoning.yogas.map((y) => `${y.name}: ${y.description}`).join("\n")}`,
      });
    }
    if (reasoning.memoryNote) {
      systemMessages.push({
        role: "system",
        content: `[Already Discussed]\n${reasoning.memoryNote}\nDo not repeat these unless asked. Build on them.`,
      });
    }
  }

  if (isTarotReading) {
    systemMessages.push({
      role: "system",
      content: chart
        ? "[Personalization Status]\nVerified birth-chart calculations are available above."
        : "[Personalization Status]\nNo verified birth-chart calculations are available. Do not invent or imply any.",
    });
  } else if (!chart) {
    systemMessages.push({
      role: "system",
      content:
        "[No chart data] Do not calculate or guess any placements, dashas or dates. Answer only from general life-stage context without naming any placements.",
    });
  }

  const todayStr = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  systemMessages.push({
    role: "system",
    content: `Date: ${todayStr}`,
  });

  if (userName) {
    systemMessages.push({ role: "system", content: `User: ${userName}` });
  }
  if (userDetails) {
    const lines: string[] = ["Details:"];
    if (!chart && userDetails.dob) lines.push(`DOB: ${userDetails.dob}`);
    if (!chart && userDetails.timeOfBirth) lines.push(`TOB: ${userDetails.timeOfBirth}`);
    if (userDetails.location) lines.push(`Location: ${userDetails.location}`);
    if (lines.length > 1) {
      systemMessages.push({ role: "system", content: lines.join("\n") });
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  const systemContent = systemMessages.map((m) => m.content).join("\n\n");
  const finalCheck = `FINAL CHECK: ${isTarotReading ? "180-240" : "200-250"} words. No headers, bullets, or intro. Direct answer in first 2-4 lines with no astrology terms. Use only [Facts]/[Yogas]/[Timing] above. Today is ${todayStr}. No disclaimers, no question at the end.`;

  try {
    const gatewayRes = await geminiChatCompletion(
      {
        messages: [
          { role: "system", content: systemContent },
          ...messages,
          ...(isTarotReading ? [{ role: "system", content: finalCheck }] : []),
        ],
        temperature: 0.4,
        max_tokens: isTarotReading ? 1200 : 1500,
        stream: true,
      },
      controller.signal,
    );
    clearTimeout(timeout);

    if (!gatewayRes.ok) {
      const text = await gatewayRes.text();
      // Refund credit on Gemini API error
      if (userRef) {
        try {
          await updateDoc(userRef, { questionsRemaining: increment(1) });
        } catch {
          /* non-critical */
        }
      }
      return new Response(text, { status: gatewayRes.status });
    }

    if (reasoningContextRef && reasoning) {
      try {
        const nextContext: StoredReasoningContext = {
          topic,
          contextPairs: reasoning.contextPairs,
          planetPositions: reasoning.planetPositions,
          recordedAt: new Date().toISOString(),
        };
        await setDoc(
          reasoningContextRef,
          {
            recentReasoningContexts: [...storedReasoningContexts, nextContext].slice(-3),
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        );
      } catch (error) {
        console.error("Unable to save structured reasoning context:", error);
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Credits-Remaining": String(questionsRemaining),
    };

    return new Response(gatewayRes.body, { headers });
  } catch (err) {
    clearTimeout(timeout);
    console.error("Gemini API error:", err);
    // Refund credit on network/fetch error
    if (userRef) {
      try {
        await updateDoc(userRef, { questionsRemaining: increment(1) });
      } catch {
        /* non-critical */
      }
    }
    return new Response(JSON.stringify({ error: "AI service unavailable. Please try again." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => handleStream(request),
    },
  },
});