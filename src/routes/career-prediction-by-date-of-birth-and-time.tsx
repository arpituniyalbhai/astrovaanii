import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import brandIcon from "@/assets/astrovaanii-logo.png";
import vaaniiPersona from "@/assets/vaanii-persona.jpg";
import { Reveal } from "@/components/landing/Reveal";
import { getChart } from "@/lib/chart-server";
import type { ChartData } from "@/lib/chart-calc";
import { auth } from "@/lib/firebase";

type GeoapifyFeature = {
  properties: {
    formatted: string;
    city?: string;
    state?: string;
    country?: string;
    lat: number;
    lon: number;
    timezone?: { offset_sec: number };
  };
};

type CareerResult = {
  success: boolean;
  answer: string;
  focus: string;
  askedAt: string;
  error?: string;
};

type PendingReading = {
  name: string;
  dob: string;
  timeOfBirth: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  timezoneOffset?: number;
  gender: string;
  focus: string;
  chart?: ChartData;
  answer?: string;
};

const GEOAPIFY_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY || "d629479cf35f491ebfb531d15f16dbfc";
const USED_KEY = "astrovaanii_career_reading_used";
const PENDING_KEY = "astrovaanii_pending_reading";
const CONVERSATIONS_KEY = "vaanii_conversations";

const focuses = [
  {
    value: "overall",
    label: "Overall career profile",
    hint: "Strengths, work style & best direction",
    desc: "The complete picture — your natural work style, strongest career houses, supportive planets and the broad direction your chart indicates.",
  },
  {
    value: "field",
    label: "Best career fields",
    hint: "Industries, roles and work environments",
    desc: "Which fields your chart favours — education, medicine, finance, technology, business, creative work, government, research or people-facing roles — read from the 10th, 6th and 11th houses.",
  },
  {
    value: "timing",
    label: "Job change & promotion timing",
    hint: "When career movement is more likely",
    desc: "Which Mahadasha and Antardasha periods support switching jobs, asking for a promotion, starting a business or taking a study risk — anchored to today's date.",
  },
  {
    value: "workstyle",
    label: "Job vs business vs leadership",
    hint: "Employment, entrepreneurship and role fit",
    desc: "Whether you are better suited to employment, leadership, entrepreneurship, advisory work, creative work or a mixed path, based on the balance of houses and planets.",
  },
  {
    value: "growth",
    label: "Skills, money & growth",
    hint: "Education, reputation and long-term potential",
    desc: "What your chart suggests about learning style, public reputation, wealth-building ability, networks and the practical steps that strengthen your career.",
  },
];

const faqs = [
  {
    q: "Can astrology predict my career by date of birth and time?",
    a: "Vedic astrology does not guarantee a job title or salary, but your Janam Kundli shows strong career indications through the 10th house, 6th house, 2nd house, 11th house, Moon nakshatra, career significators like Saturn, Sun, Mercury, Jupiter and Mars, and your active Vimshottari Dasha. This tool turns those verified chart facts into a practical career reading.",
  },
  {
    q: "Kundli se career kaise pata kare?",
    a: "Aapki Janam Kundli mein 10th house career ko dikhata hai, 6th house daily work aur obstacles ko, 11th house gains aur network ko, aur Saturn, Sun, Mercury, Jupiter aur Mars jaise planets aapki work style aur ambition ko. Current Mahadasha aur Antardasha batate hain ki abhi ka time kitna supportive hai.",
  },
  {
    q: "Which birth details are required for career prediction?",
    a: "Your date of birth, exact birth time and birthplace are needed because the ascendant, 10th house and planetary positions change with each of them. Your birthplace sets the correct latitude, longitude and timezone for Swiss Ephemeris calculations.",
  },
  {
    q: "Which house is most important for career in astrology?",
    a: "The 10th house is the primary career house in Vedic astrology. It shows profession, public status, authority and long-term achievement. The 6th house shows daily work, service, obstacles and discipline; the 11th house shows gains, networks and fulfilment of goals; the 2nd house shows family support and value of work.",
  },
  {
    q: "Which planets matter most for career prediction?",
    a: "Saturn is the classical karaka of discipline, hard work and long-term career. Sun shows leadership, authority and visibility. Mercury supports communication, analysis, commerce and adaptable work. Jupiter supports education, finance, law, medicine and ethical growth. Mars energises technical, surgical, engineering and action-oriented paths. Venus and Moon add creativity, public appeal and people-facing themes.",
  },
  {
    q: "Can this tool predict the exact job I will get?",
    a: "No. A birth chart indicates fields, work style, strengths, obstacles and timing windows rather than a guaranteed job title. It can suggest whether education, medicine, business, technology, government, creative work or advisory roles are more aligned, but your skills, choices and circumstances decide the actual outcome.",
  },
  {
    q: "How accurate is career prediction by date of birth and time?",
    a: "Accuracy improves when the birth time and birthplace are correct, because small time differences can change the ascendant and house placements. Treat the reading as a reflective guide about tendencies and timing windows, not a fixed prediction.",
  },
  {
    q: "What if I do not know my exact birth time?",
    a: "The tool lets you continue with noon as a default, but the ascendant and 10th house depend strongly on the exact time. If possible, confirm your birth time from family records, a birth certificate or hospital records for a more reliable reading.",
  },
  {
    q: "When is the best time to change jobs according to Kundli?",
    a: "The reading checks your current Mahadasha and Antardasha and compares them with upcoming periods. Career movement is often discussed during periods ruled by planets connected to your 10th, 6th, 2nd or 11th houses, or during Mercury, Jupiter, Venus or Sun antardashas that support communication, growth, recognition or gains. It gives timing windows, not an exact guaranteed date.",
  },
  {
    q: "Can astrology help me choose between a job and business?",
    a: "Yes, partially. The balance between the 10th house, 6th house, 11th house, Sun, Saturn, Jupiter, Mercury and Mars helps indicate whether structured employment, leadership roles, entrepreneurship, advisory work or creative work may suit you better. The reading describes tendencies, not a binary verdict.",
  },
  {
    q: "Can this help students choose a stream or career field?",
    a: "It can offer guidance by highlighting intellectual strengths, learning style, public recognition themes and fields that may feel more natural. It should be used alongside aptitude tests, counselling, internships and practical exposure rather than as the only basis for a major life decision.",
  },
  {
    q: "What is the role of Saturn in career astrology?",
    a: "Saturn is the classical karaka of karma, discipline, patience, responsibility and long-term achievement. A well-placed Saturn can indicate steady rise through hard work, expertise and reliability. Saturn's difficult placements may suggest delays, obstacles or the need for persistence, but they do not cancel career potential.",
  },
  {
    q: "Is this career prediction tool free?",
    a: "Yes. You get one free career reading per visitor. After that you can create a free account to continue the conversation with Vaanii, the AI astrologer, using your saved Kundli.",
  },
  {
    q: "Can I ask follow-up questions after the reading?",
    a: "Yes. After your free reading you can continue the conversation with Vaanii, the AI astrologer, where you can ask follow-up questions about job change timing, business ideas, study decisions, remedies or your current Dasha using the same chart.",
  },
  {
    q: "Is my birth data safe?",
    a: "Your birth details are used only to calculate your chart for this reading. They are stored only in your own browser's local storage so you can continue the conversation, and are never sold or shared.",
  },
];

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Career Prediction by Date of Birth and Time - AstroVaanii",
  alternateName: "AI Career Prediction from Kundli",
  applicationCategory: "LifestyleApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  url: "https://astrovaanii.in/career-prediction-by-date-of-birth-and-time",
  description:
    "Predict your career path, best fields, job change timing and business potential from your Vedic birth chart. Free AI-powered career prediction using Swiss Ephemeris calculations.",
  featureList: [
    "10th house career analysis",
    "6th and 11th house work indicators",
    "Saturn, Sun, Mercury, Jupiter and Mars karaka reading",
    "Vimshottari Dasha timing",
    "Swiss Ephemeris accuracy",
    "Lahiri ayanamsa",
    "AI personalized reading",
  ],
  provider: { "@type": "Organization", name: "AstroVaanii", url: "https://astrovaanii.in" },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://astrovaanii.in" },
    { "@type": "ListItem", position: 2, name: "Tools", item: "https://astrovaanii.in/tools" },
    {
      "@type": "ListItem",
      position: 3,
      name: "Career Prediction by Date of Birth and Time",
      item: "https://astrovaanii.in/career-prediction-by-date-of-birth-and-time",
    },
  ],
};

export const Route = createFileRoute("/career-prediction-by-date-of-birth-and-time")({
  head: () => ({
    meta: [
      { title: "Career Prediction by Date of Birth and Time | Free AI Reading" },
      {
        name: "description",
        content:
          "Get a free AI career prediction from your date of birth, birth time and birthplace. Discover your best fields, work style, job-change timing and business potential from your Kundli.",
      },
      { name: "robots", content: "index, follow" },
      {
        name: "keywords",
        content:
          "career prediction by date of birth and time, career prediction by date of birth, job prediction astrology, career kundli prediction, future career prediction by birth chart, best career by astrology, job change timing kundli, business prediction astrology",
      },
      { property: "og:title", content: "Career Prediction by Date of Birth and Time | Free AI Reading" },
      {
        property: "og:description",
        content:
          "Discover what your birth chart says about your career direction, best fields, work style, promotion timing and business potential. Free AI Vedic reading.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://astrovaanii.in/career-prediction-by-date-of-birth-and-time" },
      { property: "og:image", content: "https://astrovaanii.in/social-sharing.webp" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Career Prediction by Date of Birth and Time | Free AI Reading" },
      {
        name: "twitter:description",
        content:
          "Free Vedic career prediction from your birth chart — fields, work style, job-change timing and growth potential.",
      },
      { name: "twitter:image", content: "https://astrovaanii.in/social-sharing.webp" },
    ],
    links: [{ rel: "canonical", href: "https://astrovaanii.in/career-prediction-by-date-of-birth-and-time" }],
    scripts: [
      { type: "application/ld+json", children: JSON.stringify(appJsonLd) },
      { type: "application/ld+json", children: JSON.stringify(faqJsonLd) },
      { type: "application/ld+json", children: JSON.stringify(breadcrumbJsonLd) },
    ],
  }),
  component: CareerPredictionPage,
});

type Phase = "form" | "calculating" | "interpreting" | "result";

function stripMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s/g, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`{1,3}[^`]*`{1,3}/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*[-*+]\s/gm, "")
    .replace(/^\s*\d+\.\s/gm, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function CareerPredictionPage() {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [time, setTime] = useState("");
  const [unknownTime, setUnknownTime] = useState(false);
  const [location, setLocation] = useState("");
  const [place, setPlace] = useState<GeoapifyFeature | null>(null);
  const [suggestions, setSuggestions] = useState<GeoapifyFeature[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [focus, setFocus] = useState("overall");

  const [phase, setPhase] = useState<Phase>("form");
  const [calcStep, setCalcStep] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CareerResult | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [showSignup, setShowSignup] = useState(false);
  const [usedFree, setUsedFree] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);

  useEffect(() => {
    setUsedFree(localStorage.getItem(USED_KEY) === "true");
  }, []);

  useEffect(() => {
    if (!location.trim() || place?.properties.formatted === location) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const response = await fetch(
          `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(location)}&apiKey=${GEOAPIFY_KEY}&limit=5`,
        );
        const data = await response.json();
        setSuggestions(data.features || []);
        setShowSuggestions(Boolean(data.features?.length));
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      }
    }, 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [location, place]);

  useEffect(() => {
    if (phase !== "calculating") return;
    setCalcStep(0);
    const steps = [
      "Aligning planetary positions…",
      "Placing the ascendant and 12 houses…",
      "Reading the 10th house of career…",
      "Checking Saturn, Sun, Mercury and Jupiter…",
      "Activating your current Dasha period…",
    ];
    const timers = steps.map((_, i) => setTimeout(() => setCalcStep(i), i * 1400));
    return () => timers.forEach(clearTimeout);
  }, [phase]);

  const persistPending = (chart?: ChartData, answer?: string) => {
    const pending: PendingReading = {
      name,
      dob,
      timeOfBirth: unknownTime ? "12:00" : time,
      location: place?.properties.formatted || location,
      latitude: place?.properties.lat ?? null,
      longitude: place?.properties.lon ?? null,
      timezoneOffset: place?.properties.timezone?.offset_sec != null ? place.properties.timezone.offset_sec / 3600 : undefined,
      gender,
      focus,
      chart,
      answer,
    };
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  };

  const saveConversation = (question: string, answerText: string) => {
    try {
      const stored = localStorage.getItem(CONVERSATIONS_KEY);
      const convs = stored ? (JSON.parse(stored) as { id: string; title: string; messages: unknown[]; updatedAt: number }[]) : [];
      const id = Date.now().toString();
      const now = new Date().toISOString();
      const messages = [
        { id: `${id}-u`, type: "user", content: question, timestamp: now },
        { id: `${id}-b`, type: "bot", content: answerText, timestamp: now },
      ];
      const updated = [{ id, title: question.slice(0, 50), messages, updatedAt: Date.now() }, ...convs].slice(0, 50);
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(updated));
      setConversationId(id);
    } catch {
      /* conversation history is best-effort */
    }
  };

  const openSignup = () => {
    setShowSignup(true);
  };

  const goToSignup = () => {
    navigate({ to: "/signup" });
  };

  const submit = async () => {
    if (inFlight.current) return;
    if (!dob || (!time && !unknownTime) || !place) {
      setError("Please enter your date of birth, birth time and select your birthplace from the suggestions.");
      return;
    }
    if (usedFree) {
      openSignup();
      return;
    }

    setError("");
    setResult(null);
    setPhase("calculating");
    inFlight.current = true;

    const timeOfBirth = unknownTime ? "12:00" : time;
    const [year, month, day] = dob.split("-").map(Number);
    const [hour, minute] = timeOfBirth.split(":").map(Number);

    persistPending(undefined, undefined);

    const chartResult = await getChart({
      data: {
        year,
        month,
        day,
        hour: hour || 12,
        minute: minute || 0,
        latitude: place.properties.lat,
        longitude: place.properties.lon,
        timezoneOffset: place.properties.timezone?.offset_sec != null ? place.properties.timezone.offset_sec / 3600 : undefined,
      },
    });

    if (!chartResult.success) {
      localStorage.removeItem(PENDING_KEY);
      setError("Your Kundli could not be calculated. Please check your birth details and try again.");
      setPhase("form");
      inFlight.current = false;
      return;
    }

    persistPending(chartResult.chart, undefined);
    setPhase("interpreting");

    try {
      const local = JSON.parse(localStorage.getItem("userData") || "{}");
      const response = await fetch("/api/career-reading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          gender,
          focus,
          chart: chartResult.chart,
          email: auth.currentUser?.email || local.email,
        }),
      });
      const data = (await response.json()) as CareerResult;
      if (!response.ok || !data.success) throw new Error(data.error || "The reading could not be completed.");
      data.answer = stripMarkdown(data.answer);

      const userQuestion = `What does my birth chart say about my career? Focus: ${focuses.find((f) => f.value === focus)?.label}.`;
      saveConversation(userQuestion, data.answer);
      persistPending(chartResult.chart, data.answer);
      localStorage.setItem(USED_KEY, "true");
      setUsedFree(true);
      setResult(data);
      setPhase("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The reading could not be completed. Please try again.");
      setPhase("form");
    } finally {
      inFlight.current = false;
    }
  };

  const reset = () => {
    if (usedFree) {
      openSignup();
      return;
    }
    setPhase("form");
    setResult(null);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const calcMessages = [
    "Aligning planetary positions…",
    "Placing the ascendant and 12 houses…",
    "Reading the 10th house of career…",
    "Checking Saturn, Sun, Mercury and Jupiter…",
    "Activating your current Dasha period…",
  ];

  return (
    <main className="relative min-h-screen bg-background grain">
      <div className="orb -left-32 -top-24 h-[420px] w-[420px] bg-[color:var(--gold)]" />
      <div className="orb bottom-0 -right-24 h-[360px] w-[360px] bg-[color:var(--clay)] opacity-40" />

      <header className="relative z-10 mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2" aria-label="AstroVaanii home">
          <img src={brandIcon} alt="" width={32} height={32} className="h-8 w-8" />
          <span className="font-display text-lg">
            Astro<span className="text-primary">Vaanii</span>
          </span>
        </Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link to="/tools" className="hidden transition-colors hover:text-foreground sm:block">
            All tools
          </Link>
          <Link
            to="/signup"
            className="rounded-full bg-primary px-5 py-2 font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Ask Vaanii
          </Link>
        </nav>
      </header>

      <section className="relative z-10 mx-auto max-w-4xl px-6 py-12">
        <Reveal>
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Free Vedic Astrology Tool</p>
            <h1 className="mt-4 font-display text-4xl text-foreground md:text-5xl">
              Career Prediction by Date of Birth and Time
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
              What does your birth chart say about your career? Get an AI reading of your best fields,
              work style, promotion timing and business potential — calculated from your exact
              Kundli with Swiss Ephemeris.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">
              {["10th house analysis", "Saturn & Mercury karakas", "Dasha timing", "Swiss Ephemeris"].map((chip) => (
                <span key={chip} className="rounded-full border border-border bg-card/70 px-3 py-1.5">
                  {chip}
                </span>
              ))}
            </div>
          </div>
        </Reveal>

        {phase === "form" && (
          <Reveal delay={100}>
            <div className="mx-auto mt-10 max-w-2xl rounded-3xl border border-border bg-card/80 p-7 shadow-xl backdrop-blur-md md:p-8">
              <h2 className="font-display text-2xl text-foreground">Your birth details</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Fill the form once — we calculate your Kundli locally, then Vaanii reads your career
                indicators and replies like a personal astrologer.
              </p>

              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-foreground">
                    Your name <span className="text-muted-foreground">(optional)</span>
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full rounded-full border border-border bg-background/70 px-4 py-3 text-sm outline-none focus:border-primary/60"
                  />
                </label>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-foreground">I am</span>
                  <div className="grid grid-cols-3 gap-2">
                    {["Male", "Female", "Other"].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGender(g)}
                        className={`rounded-full border px-4 py-3 text-sm font-medium transition-colors ${
                          gender === g
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background/70 hover:border-primary/40"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <label>
                  <span className="mb-1.5 block text-sm font-medium text-foreground">Date of birth</span>
                  <input
                    type="date"
                    value={dob}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-full border border-border bg-background/70 px-4 py-3 text-sm outline-none focus:border-primary/60"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-foreground">Exact birth time</span>
                  <input
                    type="time"
                    value={time}
                    disabled={unknownTime}
                    onChange={(e) => setTime(e.target.value)}
                    className={`w-full rounded-full border border-border bg-background/70 px-4 py-3 text-sm outline-none focus:border-primary/60 ${unknownTime ? "opacity-50" : ""}`}
                  />
                </label>
                <label className="flex items-center gap-2 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={unknownTime}
                    onChange={(e) => {
                      setUnknownTime(e.target.checked);
                      if (e.target.checked) setTime("");
                    }}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span className="text-xs text-muted-foreground">I don't know my exact birth time (noon will be used)</span>
                </label>

                <label className="relative sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-foreground">Birthplace</span>
                  <input
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      setPlace(null);
                    }}
                    onFocus={() => suggestions.length && setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                    placeholder="Start typing your city or town"
                    className="w-full rounded-full border border-border bg-background/70 px-4 py-3 text-sm outline-none focus:border-primary/60"
                  />
                  {showSuggestions && suggestions.length > 0 && (
                    <div className="absolute z-20 mt-2 max-h-60 w-full overflow-y-auto rounded-2xl border border-border bg-card py-1 shadow-xl">
                      {suggestions.map((suggestion, index) => (
                        <button
                          key={`${suggestion.properties.formatted}-${index}`}
                          type="button"
                          onMouseDown={() => {
                            setPlace(suggestion);
                            setLocation(suggestion.properties.formatted);
                            setShowSuggestions(false);
                          }}
                          className="w-full px-4 py-3 text-left text-sm transition-colors hover:bg-background/60"
                        >
                          <span className="block font-medium text-foreground">{suggestion.properties.formatted}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            Coordinates and timezone used for your Kundli
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </label>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-foreground">What do you want to know?</span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {focuses.map((f) => (
                      <button
                        key={f.value}
                        type="button"
                        onClick={() => setFocus(f.value)}
                        className={`rounded-2xl border px-4 py-3 text-left transition-colors ${
                          focus === f.value
                            ? "border-primary bg-primary/10"
                            : "border-border bg-background/70 hover:border-primary/40"
                        }`}
                      >
                        <span className={`block text-sm font-medium ${focus === f.value ? "text-primary" : "text-foreground"}`}>
                          {f.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{f.hint}</span>
                        <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground/80">{f.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">
                One free reading per visitor. After your first reading you can continue the conversation
                with Vaanii, your AI astrologer.
              </p>
              {error && <p className="mt-4 text-center text-sm text-red-600">{error}</p>}

              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={submit}
                  className="rounded-full bg-primary px-8 py-3.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-opacity hover:opacity-90"
                >
                  Predict My Career
                </button>
              </div>
            </div>
          </Reveal>
        )}

        {phase === "calculating" && (
          <div className="mx-auto mt-10 max-w-2xl">
            <div className="overflow-hidden rounded-3xl border border-border bg-card/80 shadow-xl backdrop-blur-md">
              <video
                src="/vaanii-chart-loading.mp4"
                poster="/vaanii-chart-loading-poster.webp"
                autoPlay
                muted
                loop
                playsInline
                className="aspect-video w-full object-cover"
              />
              <div className="px-6 py-6 text-center">
                <p className="font-display text-xl text-foreground">Calculating your Janam Kundli</p>
                <p className="mt-2 text-sm text-primary">{calcMessages[calcStep]}</p>
                <div className="mt-4 flex justify-center gap-1.5">
                  {calcMessages.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-1.5 rounded-full transition-colors ${i <= calcStep ? "bg-primary" : "bg-border"}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {phase === "interpreting" && (
          <div className="mx-auto mt-10 max-w-2xl">
            <div className="flex items-start gap-3 rounded-3xl border border-border bg-card/80 p-6 shadow-xl backdrop-blur-md">
              <img
                src={vaaniiPersona}
                alt="Vaanii, AI astrologer"
                className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">Vaanii is reading your chart</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Studying your 10th house, Saturn, Sun, Mercury, Jupiter, Moon nakshatra and current
                  Mahadasha to map your career direction…
                </p>
                <div className="mt-4 space-y-2">
                  <div className="h-2 w-[90%] animate-pulse rounded-full bg-border/70" />
                  <div className="h-2 w-[65%] animate-pulse rounded-full bg-border/70 [animation-delay:200ms]" />
                  <div className="h-2 w-[80%] animate-pulse rounded-full bg-border/70 [animation-delay:400ms]" />
                </div>
              </div>
            </div>
          </div>
        )}

        {phase === "result" && result && (
          <Reveal delay={100}>
            <div className="mx-auto mt-10 max-w-2xl space-y-5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-sm text-primary-foreground">
                  What does my birth chart say about my career? Focus: {result.focus}.
                </div>
              </div>

              <div className="flex items-start gap-3">
                <img
                  src={vaaniiPersona}
                  alt="Vaanii, AI astrologer"
                  className="mt-1 h-10 w-10 shrink-0 rounded-full border border-border object-cover"
                />
                <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-border bg-card/90 px-5 py-4 text-sm leading-relaxed text-foreground shadow-sm backdrop-blur-md">
                  <p className="whitespace-pre-wrap">{result.answer}</p>
                  <p className="mt-4 text-xs text-muted-foreground">— Vaanii, your AI Vedic astrologer</p>
                </div>
              </div>

              <div className="rounded-3xl border border-primary/20 bg-primary/5 p-6 text-center">
                <h3 className="font-display text-xl text-foreground">Continue this conversation</h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  Ask Vaanii follow-up questions about job change timing, business ideas, study decisions,
                  remedies or your current Dasha — your chart and this reading are already saved.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  {conversationId && (
                    <Link
                      to="/chat"
                      search={{ conversation: conversationId }}
                      className="rounded-full bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      Ask a follow-up
                    </Link>
                  )}
                  <Link
                    to="/vimshottari-dasha-calculator"
                    className="rounded-full border border-border bg-background px-6 py-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40"
                  >
                    Check Dasha timing
                  </Link>
                </div>
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={reset}
                  className="rounded-full border border-border bg-background px-6 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {usedFree ? "Get another reading" : "Read for someone else"}
                </button>
              </div>
            </div>
          </Reveal>
        )}
      </section>

      <CareerGuide />
      <ContextualLinks />

      {showSignup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={() => setShowSignup(false)} />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-7 shadow-2xl">
            <div className="text-center">
              <img
                src={vaaniiPersona}
                alt="Vaanii, AI astrologer"
                className="mx-auto h-16 w-16 rounded-full border-2 border-background object-cover shadow-lg"
              />
              <h3 className="mt-4 font-display text-2xl text-foreground">You've used your free reading</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Create a free account to keep asking Vaanii about your career — job change timing,
                business decisions, study guidance, remedies and follow-up questions on your saved Kundli.
              </p>
            </div>
            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={goToSignup}
                className="w-full rounded-full bg-primary py-3.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-opacity hover:opacity-90"
              >
                Sign up free to continue
              </button>
              <Link
                to="/chat"
                onClick={() => setShowSignup(false)}
                className="block w-full rounded-full border border-border bg-background py-3.5 text-center text-sm font-medium text-foreground transition-colors hover:border-primary/40"
              >
                Continue in Vaanii chat
              </Link>
              <button
                type="button"
                onClick={() => setShowSignup(false)}
                className="w-full py-2 text-center text-xs text-muted-foreground hover:text-foreground"
              >
                Maybe later
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function CareerGuide() {
  return (
    <article className="relative z-10 mx-auto max-w-4xl px-6 py-16">
      <div className="rounded-3xl border border-border bg-card/50 p-7 md:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Vedic Career Astrology Guide</p>
        <h2 className="mt-4 font-display text-3xl text-foreground">
          Career Prediction by Date of Birth and Time: What Your Kundli Reveals
        </h2>
        <p className="mt-5 leading-relaxed text-muted-foreground">
          Career is one of the most practical questions people bring to astrology because work shapes
          daily routine, confidence, finances, relationships and long-term direction. In Vedic astrology,
          the answer is not found in a single planet or a generic zodiac sign. It is read from the
          structure of the Janam Kundli — the birth chart calculated from your exact date, time and
          place of birth — especially the houses connected to profession, daily effort, gains and public
          recognition. This free career prediction tool uses Swiss Ephemeris precision and then asks
          Vaanii, an AI astrologer trained on classical Parashara and Jaimini principles, to explain the
          chart in plain language.
        </p>
        <p className="mt-4 leading-relaxed text-muted-foreground">
          If you have ever searched for <em>"career prediction by date of birth and time"</em>,{" "}
          <em>"job prediction by kundli"</em> or <em>"best career according to astrology"</em>, the useful
          answer is a combination of five chart layers: the 10th house of career, the 6th house of work
          and obstacles, the 11th house of gains and networks, the 2nd house of value and support, and
          the running Vimshottari Dasha that decides when effort is more likely to convert into results.
          Below is how those indicators work together and what a practical reading looks like.
        </p>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            How does astrology predict your career from your birth chart?
          </h3>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            The <strong className="text-foreground">10th house</strong> is the primary career house. Its
            sign shows the kind of environment you may be drawn toward, its lord shows how career energy
            expresses itself, and its occupants add stronger themes. A well-supported 10th house often
            suggests steady public recognition, professional responsibility or a path where effort is
            visible. A 10th house influenced by difficult placements does not mean failure; it usually
            means the climb requires discipline, adaptation or a non-linear route.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            The <strong className="text-foreground">6th house</strong> is equally important because it
            governs daily work, service, competition, deadlines and obstacles. Careers that require
            analysis, healing, administration, operations, law enforcement, engineering discipline or
            problem-solving often show strong 6th house involvement. The{" "}
            <strong className="text-foreground">11th house</strong> adds the theme of gains, income,
            networks and fulfilment of goals, while the <strong className="text-foreground">2nd house</strong>{" "}
            reflects family values, financial security and how you measure the worth of work. The{" "}
            <strong className="text-foreground">5th house</strong> supports creativity, intelligence,
            teaching, media, research and speculative judgement, and the <strong className="text-foreground">1st
            house</strong> shows how your personality enters the workplace.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Planets act as career significators when they sit in or aspect these houses.{" "}
            <strong className="text-foreground">Saturn</strong> is the classical karaka of discipline,
            responsibility and long-term achievement; it favours structured professions, expertise,
            administration, engineering, law, research and slow but durable growth.{" "}
            <strong className="text-foreground">Sun</strong> supports authority, leadership, government,
            corporate visibility and roles where responsibility is public. <strong className="text-foreground">Mercury</strong>{" "}
            strengthens communication, commerce, analysis, writing, teaching, technology, negotiation and
            adaptable work. <strong className="text-foreground">Jupiter</strong> points toward education,
            finance, medicine, law, ethics, advisory roles and expansion. <strong className="text-foreground">Mars</strong>{" "}
            energises technical, surgical, engineering, sports, sales, military, entrepreneurship and
            decisive action. <strong className="text-foreground">Venus</strong> adds creativity, design,
            luxury, media, hospitality and people-facing polish, while the <strong className="text-foreground">Moon</strong>{" "}
            shows public mood, care work, real estate, transport, mass appeal and emotional intelligence.
            <strong className="text-foreground"> Rahu and Ketu</strong> often indicate unconventional,
            foreign, technology, research, sudden-change or non-traditional paths.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            What does a sample career reading look like?
          </h3>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Here is a simplified example so you know what the output reads like. Suppose a native's chart
            shows <strong className="text-foreground">Saturn in the 10th house in Capricorn</strong>,{" "}
            <strong className="text-foreground">Mercury in the 6th house in Gemini</strong>,{" "}
            <strong className="text-foreground">Jupiter aspecting the 10th</strong>, and a current{" "}
            <strong className="text-foreground">Mercury Mahadasha with Saturn Antardasha</strong>. A
            reading might say:
          </p>
          <blockquote className="mt-4 rounded-2xl border-l-4 border-primary bg-background/70 p-5 text-sm leading-relaxed text-foreground">
            <p>
              "Your career has a strong structure underneath it. Saturn in your 10th suggests that
              discipline, expertise and reliability will matter more than shortcuts. Mercury in the 6th
              adds analysis, communication and the ability to handle detailed work, while Jupiter's
              influence on the 10th supports growth through learning, advisory roles, finance, law,
              medicine or education."
            </p>
            <p className="mt-3">
              "The current Mercury-Saturn period is practical rather than flashy: it favours improving
              systems, clearing pending work, documenting your expertise and building a reputation that
              people can trust. If you are thinking about a job change, this period is better used for
              preparation and positioning than for a rushed move. A stronger opening may appear when
              Jupiter or Venus periods activate your 10th or 11th house, especially if those periods
              connect to your Mercury or Saturn placements."
            </p>
            <p className="mt-3 text-muted-foreground">
              This is an illustrative excerpt only — your actual reading depends on the complete chart,
              exact birth time and the focus you choose.
            </p>
          </blockquote>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            That is the shape of every reading this tool produces — chart facts first, then a plain
            explanation of fields, work style, obstacles and timing.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            Which career fields can your Kundli indicate?
          </h3>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            A chart rarely points to one exact job title; it points to families of work. Strong{" "}
            <strong className="text-foreground">Saturn, 10th house and 6th house</strong> combinations
            often support engineering, administration, operations, research, auditing, law, government,
            healthcare systems and technical expertise. Strong <strong className="text-foreground">Sun
            and 10th house</strong> themes support leadership, authority, politics, corporate management,
            teaching at senior levels and roles with public responsibility. Strong{" "}
            <strong className="text-foreground">Mercury</strong> supports business, trading, writing,
            consulting, software, marketing, education, data work and negotiation-heavy roles.
            <strong className="text-foreground"> Jupiter</strong> strengthens medicine, law, finance,
            education, counselling, ethics, publishing and advisory work, while{" "}
            <strong className="text-foreground">Mars</strong> favours surgery, engineering, sports,
            defence, machinery, sales drive and competitive environments. <strong className="text-foreground">Venus</strong>{" "}
            supports design, fashion, hospitality, luxury, media, beauty, arts and relationship-driven
            businesses. Rahu-Ketu placements may indicate technology, foreign exposure, research,
            innovation, niche expertise or unconventional career changes.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            The same planet can behave differently depending on house and dignity. Mercury in the 10th
            may support communication-led professions; Mercury in the 6th may support detailed analysis
            or backend operations; Mercury in the 12th may suggest foreign links, research, isolation or
            behind-the-scenes work. That is why this tool reads the whole chart rather than matching a
            sign to a job list.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            How do you find the right career timing in your Kundli?
          </h3>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Timing comes from <strong className="text-foreground">Vimshottari Dasha</strong>, the
            planetary period system used across Vedic astrology. Your life runs in cycles: each{" "}
            <strong className="text-foreground">Mahadasha</strong> is a main planetary period lasting
            6 to 20 years, and inside every Mahadasha run nine smaller{" "}
            <strong className="text-foreground">Antardasha</strong> periods, one for each planet in
            sequence. To read career timing, astrologers check which planet rules the current periods,
            where that planet sits relative to your career houses, and whether benefic or malefic
            influences are activating the 10th, 6th, 2nd or 11th houses.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Periods ruled by <strong className="text-foreground">Mercury, Jupiter, Venus or Sun</strong>{" "}
            are often read as more supportive for communication, recognition, learning, gains and
            visible progress. <strong className="text-foreground">Saturn periods</strong> can be slower
            but powerful for building expertise, clearing obstacles and earning long-term authority.{" "}
            <strong className="text-foreground">Mars or Rahu periods</strong> may favour decisive moves,
            technical work, foreign exposure or sudden opportunities, while difficult placements can
            create pressure that needs planning rather than panic. The{" "}
            <Link to="/vimshottari-dasha-calculator" className="text-primary underline underline-offset-4 hover:opacity-80">
              Vimshottari Dasha calculator
            </Link>{" "}
            shows your full Mahadasha and Antardasha timeline so you can see which period is running
            today and which comes next.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            What happens after you submit your birth details?
          </h3>
          <ol className="mt-4 space-y-3 text-muted-foreground">
            <li>
              <strong className="text-foreground">1. Your birth details are entered.</strong> Date of
              birth, exact birth time and birthplace are required because the ascendant and house
              positions change with each of them.
            </li>
            <li>
              <strong className="text-foreground">2. Your Kundli is calculated locally.</strong> The
              engine uses Swiss Ephemeris with Lahiri ayanamsa and your birthplace coordinates and
              timezone — the same astronomical standard used by professional Vedic astrologers.
            </li>
            <li>
              <strong className="text-foreground">3. Career indicators are read together.</strong> The
              10th, 6th, 2nd, 11th and 5th houses are combined with Saturn, Sun, Mercury, Jupiter, Mars,
              Venus, Moon, Rahu, Ketu and the Moon nakshatra.
            </li>
            <li>
              <strong className="text-foreground">4. Dasha timing is checked against today.</strong> The
              current Mahadasha and Antardasha, plus upcoming periods, show when effort is more likely to
              produce visible career movement.
            </li>
            <li>
              <strong className="text-foreground">5. Vaanii explains it in plain language.</strong> The AI
              astrologer turns the chart facts into practical guidance about fields, work style, obstacles
              and next steps without technical overload.
            </li>
          </ol>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            If you want the raw chart first, generate your{" "}
            <Link to="/free-kundli" className="text-primary underline underline-offset-4 hover:opacity-80">
              free Kundli
            </Link>{" "}
            and check the planet positions yourself. For a deeper understanding of why the rising sign
            matters, read{" "}
            <Link to="/blogs/what-is-lagna-in-astrology" className="text-primary underline underline-offset-4 hover:opacity-80">
              what is Lagna in astrology
            </Link>
            . If you are comparing yourself with a partner or spouse, the{" "}
            <Link to="/future-spouse-looks-prediction" className="text-primary underline underline-offset-4 hover:opacity-80">
              future spouse prediction tool
            </Link>{" "}
            and{" "}
            <Link to="/kundali-matching" className="text-primary underline underline-offset-4 hover:opacity-80">
              Kundali Matching
            </Link>{" "}
            cover relationship timing and compatibility.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">
            How to use your career reading without overthinking it
          </h3>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Treat the reading as a reflective guide, not a verdict. Use it to recognize fields that feel
            natural, avoid forcing yourself into work that constantly drains you, and time major moves
            with more awareness. Astrology describes tendencies and timing windows — your skills,
            training, interviews, negotiation and daily effort still shape the outcome. When the reading
            mentions a favourable Dasha window, that is the practical part worth acting on: it is the
            period when preparation is more likely to convert into offers, promotions or business
            traction.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            For deeper, ongoing guidance, continue the conversation with{" "}
            <Link to="/ai-astrologer" className="text-primary underline underline-offset-4 hover:opacity-80">
              Vaanii, the AI astrologer
            </Link>
            , who can answer follow-up questions on career decisions, remedies, current periods and
            practical next steps using the same Kundli. If you want a horary-style question without a
            birth chart, the{" "}
            <Link to="/ai-prashna-kundli" className="text-primary underline underline-offset-4 hover:opacity-80">
              AI Prashna Kundli
            </Link>{" "}
            can answer one focused question from the exact moment you ask.
          </p>
        </section>

        <section className="mt-10">
          <h3 className="font-display text-2xl text-foreground">Frequently asked questions</h3>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {faqs.map((faq) => (
              <div key={faq.q} className="rounded-2xl bg-background/60 p-5">
                <h4 className="font-display text-lg text-foreground">{faq.q}</h4>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </article>
  );
}

function ContextualLinks() {
  const tools = [
    ["/future-spouse-looks-prediction", "Future Spouse Looks Prediction"],
    ["/kundali-matching", "Kundali Matching"],
    ["/free-kundli", "Free Kundli Generator"],
    ["/lagna-calculator", "Lagna Calculator"],
    ["/vimshottari-dasha-calculator", "Vimshottari Dasha Calculator"],
    ["/kaal-sarp-dosha-calculator", "Kaal Sarp Dosha Calculator"],
    ["/ai-astrologer", "Free AI Astrologer"],
    ["/ai-prashna-kundli", "AI Prashna Kundli"],
    ["/tools", "All Astrology Tools"],
  ];
  const guides = [
    ["/blogs/what-is-lagna-in-astrology", "What Is Lagna?"],
    ["/blogs/how-ai-reads-your-birth-chart", "How AI Reads Your Birth Chart"],
    ["/blogs/what-is-ai-astrologer", "What Is an AI Astrologer?"],
    ["/blogs/top-5-ai-astrology-platform-in-india", "Top AI Astrology Platforms"],
    ["/blogs", "View All Blogs"],
  ];
  return (
    <section className="relative z-10 border-t border-border bg-card/40 py-14">
      <div className="mx-auto grid max-w-4xl gap-10 px-6 md:grid-cols-2">
        <LinkColumn title="Related Tools" links={tools} />
        <LinkColumn title="Read Guides" links={guides} />
      </div>
    </section>
  );
}

function LinkColumn({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <h2 className="font-display text-2xl text-foreground">{title}</h2>
      <div className="mt-4 flex flex-col gap-2.5">
        {links.map(([to, label]) => (
          <Link key={to} to={to} className="text-sm text-muted-foreground transition-colors hover:text-primary">
            {label} &rarr;
          </Link>
        ))}
      </div>
    </div>
  );
}
