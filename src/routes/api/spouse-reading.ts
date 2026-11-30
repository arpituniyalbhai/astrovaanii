import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { geminiChatCompletion } from "@/lib/gemini";
import type { ChartData } from "@/lib/chart-calc";

const focuses = {
  overall: "Overall future spouse profile — looks, personality, profession and marriage outlook",
  looks: "Physical appearance, style and first impressions of the future spouse",
  personality: "Personality, temperament, values and compatibility with the user",
  career: "Career, ambition, status and life-partner qualities of the future spouse",
  timing: "Likely marriage timing and the life phase when the spouse may enter the user's life",
} as const;

type Focus = keyof typeof focuses;

const SPOUSE_SYSTEM_PROMPT = `You are Vaanii, a senior Vedic astrologer giving a personal future-spouse reading.

READING RULES
- Answer only from the supplied verified birth-chart facts. Never invent a planet position, house, sign, nakshatra, yoga, dasha date, or chart detail.
- Describe the likely future spouse / life partner: physical looks and build, face, complexion, style, personality, temperament, values, profession or work nature, family background, and how the relationship may unfold.
- Use the classical spouse indicators present in the data: the 7th house and its lord and occupants, Venus (natural karaka of spouse and marriage), Jupiter (natural karaka of spouse for female native), the Moon's nakshatra, and the current Mahadasha/Antardasha for timing context.
- If the native's gender is known, weight the classical darakaraka convention accordingly (Venus for male native, Jupiter for female native) but still use all supplied facts.
- Stay warm, confident, specific and practical. Write like a thoughtful human astrologer, never like a textbook or report.
- Never guarantee marriage, divorce, death, health outcomes, or another person's choices. Frame everything as a reflective Vedic indication, not certainty.
- Do not use headings, bullet lists, tables, or any markdown formatting whatsoever — no asterisks, underscores, backticks, hash symbols, or bracket links. Write plain conversational paragraphs only, exactly as a human astrologer would speak.
- Match the language of the user's name/focus context; write in English unless the supplied details clearly indicate another language.
- The "Date" system message is today's date — treat it as the present. Any word like "current", "now", "present", "active" or "upcoming" refers to that date, and every timing prediction must be anchored to it. Never mention dates in the past or assume a different year.
- When giving marriage timing predictions, express them relative to today — e.g. which Dasha period is running now, when the next relationship-friendly period begins, and roughly how many years away it is — using only the period dates supplied in the chart data.
- Write 260 to 340 words. End with one practical, encouraging sentence about what the user can do.`;

function summarizeChartForSpouse(chart: ChartData) {
  const seventh = chart.houseSignNames[7];
  const seventhLord = chart.houseLords[7];
  const venus = chart.planets.Venus;
  const jupiter = chart.planets.Jupiter;
  const moon = chart.planets.Moon;
  const ascendant = chart.ascendantSignName;

  return {
    ascendant: { sign: ascendant, degree: Number(chart.ascendantDegree.toFixed(2)) },
    moon: {
      sign: moon?.signName,
      house: moon?.house,
      nakshatra: moon?.nakshatraName,
      pada: moon?.pada,
      degree: moon ? Number(moon.degree.toFixed(2)) : undefined,
    },
    seventhHouse: {
      sign: seventh,
      lord: seventhLord,
      occupants: chart.houseOccupants[7] || [],
    },
    venus: venus
      ? {
          sign: venus.signName,
          house: venus.house,
          nakshatra: venus.nakshatraName,
          pada: venus.pada,
          degree: Number(venus.degree.toFixed(2)),
        }
      : null,
    jupiter: jupiter
      ? {
          sign: jupiter.signName,
          house: jupiter.house,
          nakshatra: jupiter.nakshatraName,
          pada: jupiter.pada,
          degree: Number(jupiter.degree.toFixed(2)),
        }
      : null,
    currentPeriod: {
      mahadasha: chart.mahadasha,
      antardasha: chart.antardasha,
    },
  };
}

async function handleSpouseReading(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      gender?: string;
      focus?: string;
      chart?: ChartData;
      email?: string;
    };

    const name = body.name?.trim().slice(0, 80) || "";
    const focus = body.focus as Focus;
    const chart = body.chart;

    if (!chart || !chart.planets || !chart.ascendantSignName) {
      return Response.json(
        { error: "A calculated birth chart is required for this reading." },
        { status: 400 },
      );
    }
    if (!focus || !(focus in focuses)) {
      return Response.json({ error: "Please select a valid reading focus." }, { status: 400 });
    }

    const chartSummary = summarizeChartForSpouse(chart);

    const todayStr = new Date().toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);

    try {
      const response = await geminiChatCompletion(
        {
          temperature: 0.55,
          max_tokens: 1100,
          messages: [
            { role: "system", content: SPOUSE_SYSTEM_PROMPT },
            {
              role: "system",
              content: `Date: ${todayStr}\nUser name: ${name || "the native"}\nNative gender: ${body.gender || "not specified"}\nReading focus: ${focuses[focus]}`,
            },
            {
              role: "user",
              content: `Today is ${todayStr}. Treat this as the present date for all timing predictions.\n\nHere are my verified Vedic birth-chart facts (Lahiri ayanamsa, whole-sign houses, Swiss Ephemeris):\n${JSON.stringify(chartSummary, null, 2)}\n\nPlease give me my future spouse / life partner reading based on these facts only.`,
            },
          ],
        },
        controller.signal,
      );

      if (!response.ok) {
        console.error("Spouse reading AI request failed:", await response.text());
        return Response.json(
          { error: "Your chart was calculated, but the reading could not be completed. Please try again." },
          { status: 502 },
        );
      }

      const result = await response.json();
      const answer = result.choices?.[0]?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) {
        throw new Error("The spouse reading was empty.");
      }

      return Response.json({
        success: true,
        answer: answer.trim(),
        focus: focuses[focus],
        askedAt: new Date().toISOString(),
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    console.error("Spouse reading error:", error);
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "The reading took too long. Please try again."
        : "The reading could not be created right now. Please try again.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/spouse-reading")({
  server: {
    handlers: {
      POST: async ({ request }) => handleSpouseReading(request),
    },
  },
});
