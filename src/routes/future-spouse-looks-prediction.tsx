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

type SpouseResult = {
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
const USED_KEY = "astrovaanii_spouse_reading_used";
const PENDING_KEY = "astrovaanii_pending_reading";
const CONVERSATIONS_KEY = "vaanii_conversations";

const focuses = [
  {
    value: "overall",
    label: "Overall spouse profile",
    hint: "Looks, personality, profession & marriage outlook",
    desc: "The complete picture — appearance, temperament, career, family background and how the relationship may unfold.",
  },
  {
    value: "looks",
    label: "Physical looks & style",
    hint: "Appearance, build, face and first impressions",
    desc: "What your future husband or wife may look like — build, complexion, facial features, height and personal style — read from Venus and the 7th house.",
  },
  {
    value: "personality",
    label: "Personality & compatibility",
    hint: "Temperament, values and how you match",
    desc: "Their nature, values and daily temperament — and how well it meshes with your Moon nakshatra and ascendant.",
  },
  {
    value: "career",
    label: "Career & life-partner qualities",
    hint: "Ambition, status and partnership style",
    desc: "Their profession, ambition and approach to partnership — read from the 7th house lord and benefic influences.",
  },
  {
    value: "timing",
    label: "Marriage timing",
    hint: "When your life partner may enter your life",
    desc: "Which Mahadasha and Antardasha periods favour unions, and roughly when a serious relationship or marriage is likely.",
  },
];

const faqs = [
  {
    q: "Can astrology really predict my future spouse's looks?",
    a: "Vedic astrology does not predict with scientific certainty, but classical texts describe spouse indications through the 7th house, its lord and occupants, Venus, Jupiter for female natives, the Moon's nakshatra, and the active Vimshottari Dasha. This tool reads those verified chart facts to give a reflective picture of the kind of partner your chart indicates.",
  },
  {
    q: "Kundli se shaadi kab hogi?",
    a: "Your Kundli shows marriage timing through the Vimshottari Dasha — the Mahadasha and Antardasha running at your birth and today. Periods ruled by benefic planets placed in or aspecting your 7th house are traditionally read as relationship-friendly windows. The timing focus of this tool highlights those phases relative to today's date.",
  },
  {
    q: "Future husband kaisa hoga? What will my future husband look like?",
    a: "For a female native, the reading weighs Venus (natural spouse karaka), Jupiter (classical darakaraka for women), the 7th house sign and lord, and its occupants. Together they describe the likely appearance, build, style, profession and temperament of the person you may marry.",
  },
  {
    q: "Patni ka chehra kaisa hoga? What will my future wife look like?",
    a: "For a male native, Venus is the primary spouse significator. Its sign, house, nakshatra and degree, combined with the 7th house and its lord, give an indication of your future wife's looks, personality, career and family background.",
  },
  {
    q: "Which birth details are required?",
    a: "Your date of birth, exact birth time, and birthplace are needed because the ascendant, 7th house, and planetary positions change with each of them. Your birthplace is used to set the correct latitude, longitude, and timezone for the Swiss Ephemeris calculation.",
  },
  {
    q: "How accurate is a future spouse prediction?",
    a: "Accuracy depends on correct birth details and on how you use the reading. Treat it as a reflective guide about tendencies, timing windows, and compatibility themes — not a fixed script. Charts show indications; your choices and circumstances shape the actual outcome.",
  },
  {
    q: "What does the 7th house say about marriage?",
    a: "In Vedic astrology the 7th house represents marriage and the life partner. Its sign, lord, and any planets placed there describe the partner's qualities, the nature of married life, and the timing themes connected to unions.",
  },
  {
    q: "Why are Venus and Jupiter important for spouse prediction?",
    a: "Venus is the natural karaka (significator) of spouse, marriage, and beauty in classical Vedic astrology. Jupiter is treated as the spouse karaka for a female native. The tool reads both planets along with the 7th house so the prediction is not based on a single factor.",
  },
  {
    q: "Can this predict when I will get married?",
    a: "The reading looks at your current Mahadasha and Antardasha — the active planetary periods — to identify phases where relationship themes are likely to strengthen. It gives timing windows, not an exact guaranteed date.",
  },
  {
    q: "Can astrology predict my spouse's profession or career?",
    a: "Yes, partially. The profession is read from the 7th house lord's placement, the navamsa influence, and benefic planets in relationship houses. The reading describes the nature of work — e.g. education, business, medicine, creative fields — rather than a specific job title.",
  },
  {
    q: "What if I don't know my exact birth time?",
    a: "The tool lets you continue with noon as a default, but house positions — especially the 7th house — depend on the exact time. If possible, confirm your birth time from family records or a birth certificate for the most reliable reading.",
  },
  {
    q: "Is this tool free?",
    a: "Yes. You get one free spouse reading per visitor. After that you can create a free account to continue the conversation with Vaanii, the AI astrologer, using your saved Kundli.",
  },
  {
    q: "Can I ask follow-up questions after the reading?",
    a: "Yes. After your free reading you can continue the conversation with Vaanii, the AI astrologer, where you can ask follow-up questions about compatibility, timing, or remedies using the same chart.",
  },
  {
    q: "Is my birth data safe?",
    a: "Your birth details are used only to calculate your chart for this reading. They are stored only in your own browser's local storage so you can continue the conversation, and are never sold or shared.",
  },
];

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Future Spouse Looks Prediction - AstroVaanii",
  alternateName: "AI Future Husband Wife Looks Predictor",
  applicationCategory: "LifestyleApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  url: "https://astrovaanii.in/future-spouse-looks-prediction",
  description:
    "Predict your future spouse's looks, personality, profession and marriage timing from your Vedic birth chart. Free AI-powered spouse prediction using Swiss Ephemeris calculations.",
  featureList: [
    "7th house spouse analysis",
    "Venus and Jupiter karaka reading",
    "Vimshottari Dasha marriage timing",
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
      name: "Future Spouse Looks Prediction",
      item: "https://astrovaanii.in/future-spouse-looks-prediction",
    },
  ],
};

export const Route = createFileRoute("/future-spouse-looks-prediction")({
  head: () => ({
    meta: [
      { title: "Future Spouse Looks Prediction | Free AI Reading" },
      {
        name: "description",
        content:
          "Predict your future spouse's looks, personality, profession and marriage timing from your Kundli. Free Vedic reading using the 7th house, Venus, Jupiter and Dasha.",
      },
      { name: "robots", content: "index, follow" },
      {
        name: "keywords",
        content:
          "future spouse looks prediction, husband looks prediction, wife looks prediction, future husband prediction by date of birth, life partner prediction astrology, future wife personality prediction, marriage prediction kundli",
      },
      { property: "og:title", content: "Future Spouse Looks Prediction | Free AI Reading" },
      {
        property: "og:description",
        content:
          "Discover what your birth chart says about your future spouse's appearance, personality, career and marriage timing. Free AI Vedic reading.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://astrovaanii.in/future-spouse-looks-prediction" },
      { property: "og:image", content: "https://astrovaanii.in/social-sharing.webp" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Future Spouse Looks Prediction | Free AI Reading" },
      {
        name: "twitter:description",
        content:
          "Free Vedic prediction of your future spouse's looks, personality, profession and marriage timing from your birth chart.",
      },
      { name: "twitter:image", content: "https://astrovaanii.in/social-sharing.webp" },
    ],
    links: [{ rel: "canonical", href: "https://astrovaanii.in/future-spouse-looks-prediction" }],
    scripts: [
      { type: "application/ld+json", children: JSON.stringify(appJsonLd) },
      { type: "application/ld+json", children: JSON.stringify(faqJsonLd) },
      { type: "application/ld+json", children: JSON.stringify(breadcrumbJsonLd) },
    ],
  }),
  component: FutureSpousePage,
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

function FutureSpousePage() {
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
  const [result, setResult] = useState<SpouseResult | null>(null);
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

  // Animated step text while the Kundli is being calculated.
  useEffect(() => {
    if (phase !== "calculating") return;
    setCalcStep(0);
    const steps = [
      "Aligning planetary positions…",
      "Placing the ascendant and 12 houses…",
      "Reading the 7th house of marriage…",
      "Checking Venus, Jupiter and Moon…",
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
    if (!dob || !time && !unknownTime || !place) {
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

    // Save form details up-front so a signup mid-flow can reuse them.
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
      const response = await fetch("/api/spouse-reading", {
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
      const data = (await response.json()) as SpouseResult;
      if (!response.ok || !data.success) throw new Error(data.error || "The reading could not be completed.");
      data.answer = stripMarkdown(data.answer);

      const userQuestion = `What does my birth chart say about my future spouse? Focus: ${focuses.find((f) => f.value === focus)?.label}.`;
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
    "Reading the 7th house of marriage…",
    "Checking Venus, Jupiter and Moon…",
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
              Future Spouse Looks Prediction
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
              What does your birth chart say about your future husband or wife? Get an AI reading of your
              partner's looks, personality, profession and marriage timing — calculated from your exact
              Kundli with Swiss Ephemeris.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">
              {["7th house analysis", "Venus & Jupiter karakas", "Dasha timing", "Swiss Ephemeris"].map((chip) => (
                <span key={chip} className="rounded-full border border-border bg-card/70 px-3 py-1.5">
                  {chip}
                </span>
              ))}
            </div>
          </div>
        </Reveal>

        {/* ── FORM ── */}
        {phase === "form" && (
          <Reveal delay={100}>
            <div className="mx-auto mt-10 max-w-2xl rounded-3xl border border-border bg-card/80 p-7 shadow-xl backdrop-blur-md md:p-8">
              <h2 className="font-display text-2xl text-foreground">Your birth details</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Fill the form once — we calculate your Kundli locally, then Vaanii reads your marriage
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
                  Predict My Future Spouse
                </button>
              </div>
            </div>
          </Reveal>
        )}

        {/* ── KUNDLI CALCULATION ANIMATION ── */}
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

        {/* ── AI INTERPRETING ── */}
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
                  Studying your 7th house, Venus, Jupiter, Moon nakshatra and current Mahadasha to
                  describe your future spouse…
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

        {/* ── RESULT (chat style) ── */}
        {phase === "result" && result && (
          <Reveal delay={100}>
            <div className="mx-auto mt-10 max-w-2xl space-y-5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-sm text-primary-foreground">
                  What does my birth chart say about my future spouse? Focus: {result.focus}.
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
                  Ask Vaanii follow-up questions about compatibility, marriage timing, remedies or your
                  current Dasha — your chart and this reading are already saved.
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
                    to="/kundali-matching"
                    className="rounded-full border border-border bg-background px-6 py-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40"
                  >
                    Check Kundali Matching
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

      {/* ── SEO CONTENT ── */}
      <SpouseGuide />
      <ContextualLinks />

      {/* ── SIGNUP POPUP ── */}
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
                Create a free account to keep asking Vaanii about your future spouse — compatibility,
                marriage timing, remedies and follow-up questions on your saved Kundli.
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

function SpouseGuide() {
  return (
    <article className="relative z-10 mx-auto max-w-4xl px-6 py-16">
      <div className="rounded-3xl border border-border bg-card/50 p-7 md:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Vedic Spouse Prediction Guide</p>
        <h2 className="mt-4 font-display text-3xl text-foreground">
          Future Spouse Looks Prediction: What Your Kundli Reveals
        </h2>
        <p className="mt-5 leading-relaxed text-muted-foreground">
          Marriage is one of the most discussed themes in Vedic astrology, and classical texts have
          mapped it carefully. Your Janam Kundli — the birth chart calculated from your exact date,
          time and place of birth — holds specific houses, planets and periods that describe the kind
          of person you are likely to marry, their appearance, temperament, profession, and the phase
          of life when the relationship becomes serious. This free future spouse prediction tool
          reads those indicators with Swiss Ephemeris precision and explains them through Vaanii, an
          AI astrologer trained on classical Parashara and Jaimini principles.
        </p>
        <p className="mt-4 leading-relaxed text-muted-foreground">
          If you have ever wondered <em>"future husband kaisa hoga?"</em> or{" "}
          <em>"patni ka chehra kaisa hoga?"</em>, the answer lies in five places of your chart: the
          7th house of marriage, Venus the natural karaka of spouse and beauty, Jupiter (the spouse
          significator for female natives), the Moon's nakshatra, and your running Vimshottari Dasha.
          Below is how each one works — and what a real reading looks like.
        </p>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            How does astrology predict your future spouse's looks?
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Physical appearance is read primarily from <strong className="text-foreground">Venus</strong>,
            the planet of beauty, attraction and partnership, and from the <strong className="text-foreground">7th
            house</strong> — the house of marriage — along with its lord and any planets sitting inside
            it. The sign Venus occupies describes the general type: Venus in Taurus or Libra often
            indicates a well-groomed, charming partner; Venus in Aries or Sagittarius suggests a
            fitter, more energetic personality. The nakshatra and degree refine the picture further —
            for example, Venus in Purva Phalguni tends toward a striking, expressive appearance, while
            Venus in Uttara Ashadha suggests a calmer, more composed look.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            For a female native, <strong className="text-foreground">Jupiter</strong> is additionally
            weighed as the classical darakaraka — the spouse significator — so its sign, house and
            nakshatra shape the description of the future husband's personality and bearing. Your own{" "}
            <Link to="/lagna-calculator" className="text-primary underline underline-offset-4 hover:opacity-80">
              Lagna (ascendant)
            </Link>{" "}
            matters too: it sets the baseline of what you are drawn to.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            What does a sample spouse reading look like?
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Here is a simplified example so you know what the output reads like. Suppose a native's
            chart shows <strong className="text-foreground">Venus placed in the 7th house in Taurus</strong>,
            with the 7th lord Mercury sitting in the 10th house of career, and a current{" "}
            <strong className="text-foreground">Venus Mahadasha</strong>. A reading might say:
          </p>
          <blockquote className="mt-4 rounded-2xl border-l-4 border-primary bg-background/70 p-5 text-sm leading-relaxed text-foreground">
            "Your future spouse is likely to be someone with a warm, well-presented appearance — good
            grooming, a pleasant face, and a calm, affectionate manner. Venus in your 7th house in
            Taurus suggests a partner who values comfort, loyalty and a stable home. The 7th lord in
            the 10th points to a career-oriented or professionally settled person. Because your
            Venus Mahadasha is active now, the next few years are a strong window for meeting and
            committing to the right person."
          </blockquote>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            That is the shape of every reading this tool produces — chart facts first, then a plain
            description of looks, personality, work and timing.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            How do personality and profession show up in the spouse chart?
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Personality is read from the combination of the <strong className="text-foreground">7th
            house sign and lord</strong>, the occupants of that house, and Venus-Jupiter placement.
            A benefic-occupied 7th house (Jupiter, Venus, Mercury, or a well-placed Moon) generally
            indicates a gentle, supportive partner; a 7th house influenced by Saturn or Mars suggests
            a more serious, disciplined or strong-willed temperament. Values and family orientation
            come from the 4th house (home and mother) and the 9th house (dharma and in-laws).
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Profession is read from where the <strong className="text-foreground">7th house lord</strong>{" "}
            sits and which houses it rules. A 7th lord placed in the 10th of career, or aspected by
            Jupiter, often indicates a partner in education, medicine, law, finance, or an established
            profession. The reading describes the <em>nature</em> of the work rather than a specific
            job title, because charts show tendencies — not job offers.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            How do you find the right marriage timing in your Kundli?
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Timing comes from <strong className="text-foreground">Vimshottari Dasha</strong>, the
            planetary period system used across Vedic astrology. Your life runs in cycles: each{" "}
            <strong className="text-foreground">Mahadasha</strong> is a main planetary period lasting
            6 to 20 years (Saturn 19, Jupiter 16, Mercury 17, Venus 20, and so on), and inside every
            Mahadasha run nine smaller <strong className="text-foreground">Antardasha</strong> periods,
            one for each planet in sequence.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            To read marriage timing, astrologers check three things together: which planet rules your
            current Mahadasha and Antardasha, where that planet sits relative to your 7th house, and
            whether benefic planets are activating relationship houses. A Jupiter or Venus period
            touching your 7th house is classically read as a relationship-friendly window; heavy
            Saturn or Rahu periods often slow commitments down. The{" "}
            <Link to="/vimshottari-dasha-calculator" className="text-primary underline underline-offset-4 hover:opacity-80">
              Vimshottari Dasha calculator
            </Link>{" "}
            shows your full Mahadasha and Antardasha timeline so you can see exactly which period is
            running today and which comes next.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            How is this future spouse prediction calculated?
          </h2>
          <ol className="mt-4 space-y-3 text-muted-foreground">
            <li>
              <strong className="text-foreground">1. Your birth details are entered.</strong> Date of
              birth, exact birth time, and birthplace are required because the ascendant and house
              positions change with each of them.
            </li>
            <li>
              <strong className="text-foreground">2. Your Kundli is calculated locally.</strong> The
              engine uses Swiss Ephemeris with Lahiri ayanamsa and your birthplace coordinates and
              timezone — the same astronomical standard used by professional Vedic astrologers.
            </li>
            <li>
              <strong className="text-foreground">3. Marriage indicators are read together.</strong>{" "}
              The 7th house, its lord and occupants, Venus, Jupiter, the Moon's nakshatra, and the
              current Mahadasha/Antardasha are combined into one coherent picture.
            </li>
            <li>
              <strong className="text-foreground">4. Vaanii explains it in plain language.</strong> The
              AI astrologer turns the chart facts into a readable prediction about looks,
              personality, profession and timing — without technical overload.
            </li>
          </ol>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            If you want the raw chart first, generate your{" "}
            <Link to="/free-kundli" className="text-primary underline underline-offset-4 hover:opacity-80">
              free Kundli
            </Link>{" "}
            and check the planet positions yourself. And if you already have a specific person in
            mind, the{" "}
            <Link to="/kundali-matching" className="text-primary underline underline-offset-4 hover:opacity-80">
              Kundali Matching tool
            </Link>{" "}
            is the right next step — it is most useful once you have shortlisted a partner, because it
            compares two birth charts through the classical Ashta Koota Gun Milan system (36 points
            across eight compatibility factors) to show how well your charts align for marriage.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">
            How should you use this prediction?
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Treat the reading as a reflective guide, not a verdict. Use it to recognize the right kind
            of partner when they appear, to time serious commitments well, and to notice relationship
            patterns early. Astrology describes tendencies and timing windows — your choices,
            communication and effort still shape the outcome. When the reading mentions a favourable
            Dasha window, that is the practical part worth acting on: it is the period when effort
            toward marriage tends to convert into results.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            For deeper, ongoing guidance, continue the conversation with{" "}
            <Link to="/ai-astrologer" className="text-primary underline underline-offset-4 hover:opacity-80">
              Vaanii, the AI astrologer
            </Link>
            , who can answer follow-up questions on compatibility, remedies and your current period
            using the same Kundli.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl text-foreground">Frequently asked questions</h2>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {faqs.map((faq) => (
              <div key={faq.q} className="rounded-2xl bg-background/60 p-5">
                <h3 className="font-display text-lg text-foreground">{faq.q}</h3>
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
