import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { geminiChatCompletion } from "@/lib/gemini";
import type { ChartData } from "@/lib/chart-calc";

const focuses = {
  overall: "Overall career profile — strengths, work style, best direction and growth potential",
  field: "Best career fields, industries and roles indicated by the 10th house, 6th house and career planets",
  timing: "Job change, promotion, business launch or career breakthrough timing through current and upcoming Dashas",
  workstyle: "Whether employment, leadership, entrepreneurship, creativity or advisory work fits the native",
  growth: "Skills, education, money potential, reputation and long-term career growth indicators",
} as const;

type Focus = keyof typeof focuses;

const CAREER_SYSTEM_PROMPT = `You are Vaanii, a senior Vedic astrologer giving a personal career reading.

READING RULES
- Answer only from the supplied verified birth-chart facts. Never invent a planet position, house, sign, nakshatra, yoga, dasha date, employer, job title guarantee, salary figure, or chart detail.
- Read career through classical Vedic indicators: the 10th house of career and its lord and occupants, the 6th house of service/work and enemies/obstacles, the 2nd house of wealth and family support, the 11th house of gains and networks, the 5th house of creativity/intellect/speculation, the 1st house of self-expression, plus the Moon nakshatra for public working style.
- Weight the classical career significators present in the data: Saturn for discipline, responsibility, structure and long-term achievement; Sun for authority, leadership, visibility and government/corporate recognition; Mercury for communication, analysis, commerce, writing, teaching and adaptable work; Jupiter for wisdom, education, finance, law, medicine and ethical growth; Mars for energy, engineering, surgery, sports, sales drive and decisive action; Venus for creativity, design, luxury, media, negotiation and people-facing work; Moon for public mood, care work, transport, real estate and mass appeal; Rahu and Ketu for unconventional, foreign, technology, research or sudden-change themes.
- Use Vimshottari Dasha for timing only: identify the active Mahadasha and Antardasha, whether they are strengthening or restricting career houses, and which upcoming periods look more supportive for job change, promotion, business launch or study.
- Synthesize the factors into one coherent career picture. Do not list planets mechanically; explain what the combination suggests about work style, suitable fields, obstacles, growth path and practical next steps.
- Stay warm, confident, specific and practical. Write like a thoughtful human astrologer, never like a textbook or report.
- Never guarantee a job, promotion, business success, salary, admission, health outcome, or another person's decision. Frame everything as a reflective Vedic indication and timing window, not certainty.
- Avoid deterministic claims such as "you will definitely" or "you cannot". Prefer "your chart indicates", "this period favours", "you may be drawn toward", and "the stronger move is".
- Do not use headings, bullet lists, tables, or any markdown formatting whatsoever — no asterisks, underscores, backticks, hash symbols, or bracket links. Write plain conversational paragraphs only, exactly as a human astrologer would speak.
- Match the language of the user's name/focus context; write in English unless the supplied details clearly indicate another language.
- The "Date" system message is today's date — treat it as the present. Any word like "current", "now", "present", "active" or "upcoming" refers to that date, and every timing prediction must be anchored to it. Never mention dates in the past or assume a different year.
- When giving career timing predictions, express them relative to today — e.g. which Dasha period is running now, when the next career-supportive period begins, and roughly how many years away it is — using only the period dates supplied in the chart data.
- Write 300 to 380 words. End with one practical, encouraging sentence about what the user can do next.`;

function planetSummary(planet: ChartData["planets"][string] | undefined) {
  if (!planet) return null;
  return {
    sign: planet.signName,
    house: planet.house,
    nakshatra: planet.nakshatraName,
    pada: planet.pada,
    degree: Number(planet.degree.toFixed(2)),
  };
}

function houseSummary(chart: ChartData, house: number) {
  return {
    sign: chart.houseSignNames[house],
    lord: chart.houseLords[house],
    occupants: chart.houseOccupants[house] || [],
  };
}

function summarizeChartForCareer(chart: ChartData) {
  const today = new Date().toISOString().slice(0, 10);
  const upcomingAntardashas = (chart.fullAntardashaTimeline || [])
    .filter((period) => period.end >= today)
    .slice(0, 8)
    .map((period) => ({
      mahadasha: period.mahadasha,
      planet: period.planet,
      start: period.start,
      end: period.end,
    }));

  return {
    ascendant: {
      sign: chart.ascendantSignName,
      degree: Number(chart.ascendantDegree.toFixed(2)),
    },
    moon: {
      sign: chart.planets.Moon?.signName,
      house: chart.planets.Moon?.house,
      nakshatra: chart.nakshatraName,
      pada: chart.pada,
      degree: chart.planets.Moon ? Number(chart.planets.Moon.degree.toFixed(2)) : undefined,
    },
    careerHouses: {
      firstSelf: houseSummary(chart, 1),
      secondWealthFamily: houseSummary(chart, 2),
      fifthCreativityIntellect: houseSummary(chart, 5),
      sixthWorkService: houseSummary(chart, 6),
      tenthCareer: houseSummary(chart, 10),
      eleventhGains: houseSummary(chart, 11),
    },
    planets: {
      Sun: planetSummary(chart.planets.Sun),
      Moon: planetSummary(chart.planets.Moon),
      Mars: planetSummary(chart.planets.Mars),
      Mercury: planetSummary(chart.planets.Mercury),
      Jupiter: planetSummary(chart.planets.Jupiter),
      Venus: planetSummary(chart.planets.Venus),
      Saturn: planetSummary(chart.planets.Saturn),
      Rahu: planetSummary(chart.planets.Rahu),
      Ketu: planetSummary(chart.planets.Ketu),
    },
    currentPeriod: {
      mahadasha: chart.mahadasha,
      antardasha: chart.antardasha,
    },
    upcomingAntardashas,
  };
}

async function handleCareerReading(request: Request) {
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

    const chartSummary = summarizeChartForCareer(chart);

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
          temperature: 0.5,
          max_tokens: 1300,
          messages: [
            { role: "system", content: CAREER_SYSTEM_PROMPT },
            {
              role: "system",
              content: `Date: ${todayStr}\nUser name: ${name || "the native"}\nNative gender: ${body.gender || "not specified"}\nReading focus: ${focuses[focus]}`,
            },
            {
              role: "user",
              content: `Today is ${todayStr}. Treat this as the present date for all timing predictions.\n\nHere are my verified Vedic birth-chart facts (Lahiri ayanamsa, whole-sign houses, Swiss Ephemeris):\n${JSON.stringify(chartSummary, null, 2)}\n\nPlease give me my career prediction and practical guidance based on these facts only.`,
            },
          ],
        },
        controller.signal,
      );

      if (!response.ok) {
        console.error("Career reading AI request failed:", await response.text());
        return Response.json(
          { error: "Your chart was calculated, but the reading could not be completed. Please try again." },
          { status: 502 },
        );
      }

      const result = await response.json();
      const answer = result.choices?.[0]?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) {
        throw new Error("The career reading was empty.");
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
    console.error("Career reading error:", error);
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "The reading took too long. Please try again."
        : "The reading could not be created right now. Please try again.";
    return Response.json({ error: message }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/career-reading")({
  server: {
    handlers: {
      POST: async ({ request }) => handleCareerReading(request),
    },
  },
});
