import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { signOut } from "firebase/auth";
import { auth, onUserDoc, getUserDoc } from "@/lib/firebase";
import { clearAppStorage } from "@/lib/session";
import { getChart } from "@/lib/chart-server";
import type { ChartData } from "@/lib/chart-calc";
import vaaniiPersona from "@/assets/vaanii-persona.jpg";
import brandIcon from "@/assets/astrovaanii-logo.png";
import { FreeTools, FreeToolsNavButton } from "@/components/free-Tools";
import { VedicTarotNavButton, VedicTarotReading } from "@/components/VedicTarotReading";
import { ArrowUp, FileText, Mic } from "lucide-react";
import { PricingDialog } from "@/components/PricingDialog";
import relationshipReportImage from "@/assets/report-kundli.jpg";
import wealthReportImage from "@/assets/report-wealth.jpg";
import personalReportImage from "@/assets/report-pastlife.jpg";

const suggestedQuestions = [
  "When does my chart open up for marriage?",
  "What is Saturn doing to my chart right now?",
  "Is a change of field worth it for me this year?",
  "What is my running mahadasha bringing over the next year?",
];

const DAILY_FREE_KEY = "vaanii_daily_free";
const FREE_CLAIM_KEY = "vaanii_free_claimed";

function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function initDailyFree(): { day: string; used: boolean } {
  const today = localTodayKey();
  if (typeof window === "undefined") return { day: today, used: false };
  try {
    const stored = JSON.parse(localStorage.getItem(DAILY_FREE_KEY) || "null");
    if (stored && stored.day === today) return stored;
    const fresh = { day: today, used: false };
    localStorage.setItem(DAILY_FREE_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    return { day: today, used: false };
  }
}

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — AstroVaanii" },
      {
        name: "description",
        content: "Your personal AI astrologer dashboard. Get personalized readings and insights.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const navigate = useNavigate();
  const [inputValue, setInputValue] = useState("");
  const [activeTab, setActiveTab] = useState("chat");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);
  const [showComingSoonPopup, setShowComingSoonPopup] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [userName, setUserName] = useState(() => {
    if (typeof window !== "undefined") {
      const local = JSON.parse(localStorage.getItem("userData") || "{}");
      return local.name || "User";
    }
    return "User";
  });
  const [questionsRemaining, setQuestionsRemaining] = useState(0);
  const [chart, setChart] = useState<ChartData | null>(() => {
    if (typeof window === "undefined") return null;
    return JSON.parse(localStorage.getItem("userData") || "{}").chart || null;
  });
  const [todayDate, setTodayDate] = useState("");
  const [userEmail, setUserEmail] = useState(() => {
    if (typeof window !== "undefined") {
      const local = JSON.parse(localStorage.getItem("userData") || "{}");
      return local.email || "";
    }
    return "";
  });
  const [placeholderWord, setPlaceholderWord] = useState("career");
  const [displayWord, setDisplayWord] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const wordIndexRef = useRef(0);
  const charIndexRef = useRef(0);
  const [dailyFree, setDailyFree] = useState(initDailyFree);
  const [now, setNow] = useState(() => Date.now());
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const words = ["your career path and growth", "love and relationships", "marriage and family life", "job opportunities and work", "money and financial decisions"];
  const wordDisplayDuration = 2000;

  useEffect(() => {
    const speed = isDeleting ? 50 : 100;
    const word = words[wordIndexRef.current];

    const timeout = setTimeout(() => {
      if (!isDeleting) {
        if (charIndexRef.current < word.length) {
          setDisplayWord(word.slice(0, charIndexRef.current + 1));
          charIndexRef.current += 1;
        } else {
          setIsDeleting(true);
          setTimeout(() => setIsDeleting(false), wordDisplayDuration);
        }
      } else {
        if (charIndexRef.current > 0) {
          setDisplayWord(word.slice(0, charIndexRef.current - 1));
          charIndexRef.current -= 1;
        } else {
          setIsDeleting(false);
          wordIndexRef.current = (wordIndexRef.current + 1) % words.length;
          charIndexRef.current = 0;
        }
      }
    }, speed);

    return () => clearTimeout(timeout);
  }, [displayWord, isDeleting, wordDisplayDuration]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      setDailyFree((prev) => {
        const today = localTodayKey();
        if (prev.day === today) return prev;
        const fresh = { day: today, used: false };
        localStorage.setItem(DAILY_FREE_KEY, JSON.stringify(fresh));
        return fresh;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Get today's date in formatted string
    const today = new Date();
    const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };
    setTodayDate(today.toLocaleDateString("en-IN", options));

    // Check if popup was shown today
    const lastPopupDate = localStorage.getItem("lastDailyPopupDate");
    const todayStr = today.toDateString();

    if (lastPopupDate !== todayStr) {
      setShowWelcomePopup(true);
    }
  }, []);

  const handlePopupClose = () => {
    setShowWelcomePopup(false);
    localStorage.setItem("lastDailyPopupDate", new Date().toDateString());
  };

  const handleDailyPredictionClick = () => {
    handlePopupClose();
    navigate({ to: "/chat", search: { draft: "Hey vaani tell my today predictions" } });
  };

  const handleSignOut = async () => {
    try {
      clearAppStorage();
      await signOut(auth);
    } catch (error) {
      console.error("Sign out failed:", error);
    } finally {
      navigate({ to: "/", replace: true });
    }
  };

  useEffect(() => {
    const local = JSON.parse(localStorage.getItem("userData") || "{}");
    const email = auth.currentUser?.email || local.email;
    if (email) {
      setUserEmail(email);
      const unsub = onUserDoc(email, (data) => {
        if (data) {
          setUserName((data.name as string) || "User");
          setQuestionsRemaining((data.questionsRemaining as number) ?? 0);
        }
      });
      // If localStorage has no chart data but Firestore has birth data, recalculate
      if (!local.chart && local.latitude == null) {
        getUserDoc(email).then((doc: any) => {
          if (doc?.dob && doc?.timeOfBirth && doc.latitude != null && doc.longitude != null) {
            const stored: any = { ...local, ...doc };
            const [y, m, d] = doc.dob.split("-").map(Number);
            const [h, min] = doc.timeOfBirth.split(":").map(Number);
            getChart({
              data: {
                year: y,
                month: m,
                day: d,
                hour: h || 12,
                minute: min || 0,
                latitude: doc.latitude,
                longitude: doc.longitude,
                timezoneOffset: doc.timezoneOffset,
              },
            }).then((result: any) => {
              if (result.success) {
                stored.chart = result.chart;
                localStorage.setItem("userData", JSON.stringify(stored));
                setChart(result.chart);
              }
            });
          }
        });
      }
      return unsub;
    }
    if (local.name) setUserName(local.name);
  }, []);

  const handleSendMessage = () => {
    const draft = inputValue.trim();
    if (!draft) return;
    navigate({ to: "/chat", search: { draft } });
    setInputValue("");
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const draft = inputValue.trim();
      if (!draft) return;
      navigate({ to: "/chat", search: { draft } });
    }
  };

  const currentDasha = chart?.mahadasha && chart?.antardasha ? chart : null;
  const upcomingAntardasha = currentDasha
    ? currentDasha.fullAntardashaTimeline.find((period) =>
        period.mahadasha === currentDasha.mahadasha.planet &&
        new Date(period.start).getTime() >= new Date(currentDasha.antardasha.end).getTime(),
      )
    : undefined;

  const hasCredits = questionsRemaining > 0;
  const freeUsedToday = dailyFree.day === localTodayKey() ? dailyFree.used : false;
  const canClaimFree = !hasCredits && !freeUsedToday;
  const nextMidnight = new Date();
  nextMidnight.setHours(24, 0, 0, 0);
  const countdown = formatCountdown(nextMidnight.getTime() - now);

  const nextMahadasha = currentDasha
    ? currentDasha.fullAntardashaTimeline.find(
        (period) =>
          period.mahadasha !== currentDasha.mahadasha.planet &&
          new Date(period.start).getTime() > Date.now(),
      )
    : undefined;
  const daysLeftInAntardasha = currentDasha
    ? Math.max(
        0,
        Math.ceil(
          (new Date(currentDasha.antardasha.end).getTime() - Date.now()) / 86400000,
        ),
      )
    : 0;

  const handleClaimFreeQuestion = () => {
    const today = localTodayKey();
    const updated = { day: today, used: true };
    setDailyFree(updated);
    localStorage.setItem(DAILY_FREE_KEY, JSON.stringify(updated));
    localStorage.setItem(FREE_CLAIM_KEY, today);
    navigate({ to: "/chat" });
  };

  const askAboutDasha = (question: string) => {
    navigate({ to: "/chat", search: { draft: question } });
  };

  return (
    <main className="relative min-h-screen bg-background grain overflow-x-hidden">
      <div className="orb h-[420px] w-[420px] bg-[color:var(--gold)] -left-32 -top-24" />
      <div className="orb h-[360px] w-[360px] bg-[color:var(--clay)] -right-24 bottom-0 opacity-40" />

      <div className="relative z-10 flex flex-col md:flex-row min-h-screen">
        {/* Mobile sidebar overlay */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* Mobile sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 transform border-r border-border bg-card/95 backdrop-blur-md transition-transform duration-300 md:hidden ${
            isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <span className="font-display text-lg">
              Astro<span className="text-primary">Vaanii</span>
            </span>
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <nav className="flex-1 px-4 py-6 space-y-1">
            <button
              onClick={() => {
                setActiveTab("chat");
                setIsSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                activeTab === "chat"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              Chat
            </button>
            <button
              onClick={() => {
                navigate({ to: "/voice" });
                setIsSidebarOpen(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <Mic width={18} height={18} aria-hidden="true" />
              Voice Chat
            </button>
            <PricingDialog
              onTriggerClick={() => setIsSidebarOpen(false)}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              Pricing
            </PricingDialog>
            <button
              onClick={() => {
                navigate({ to: "/my-chart" });
                setIsSidebarOpen(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M3 12h18M12 3v18M12 12l-4 4M12 12l4 4M12 12l-4-4M12 12l4-4" />
              </svg>
              My Chart
            </button>
            <button
              onClick={() => {
                navigate({ to: "/reports" });
                setIsSidebarOpen(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <FileText size={18} aria-hidden="true" />
              Reports
            </button>
            <VedicTarotNavButton
              active={activeTab === "tarot"}
              onClick={() => {
                setActiveTab("tarot");
                setIsSidebarOpen(false);
              }}
            />
            <FreeToolsNavButton
              active={activeTab === "free-tools"}
              onClick={() => {
                setActiveTab("free-tools");
                setIsSidebarOpen(false);
              }}
            />
            <button
              onClick={() => {
                setActiveTab("more");
                setIsSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                activeTab === "more"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="1" />
                <circle cx="12" cy="5" r="1" />
                <circle cx="12" cy="19" r="1" />
              </svg>
              More
            </button>
          </nav>
          <div className="px-4 py-4 border-t border-border">
            <button
              onClick={() => {
                setIsSidebarOpen(false);
                void handleSignOut();
              }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Sign out
            </button>
          </div>
        </aside>

        {/* Desktop sidebar */}
        <aside className="hidden md:flex w-64 flex-col border-r border-border bg-card/60 backdrop-blur-md h-screen sticky top-0">
          {/* Logo */}
          <div className="flex items-center gap-3 px-6 py-5 border-b border-border">
            <img src={brandIcon} alt="" width={32} height={32} className="h-8 w-8" />
            <span className="font-display text-lg">
              Astro<span className="text-primary">Vaanii</span>
            </span>
          </div>

          {/* Profile section */}
          <div className="px-4 py-4 border-b border-border">
            <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-background/50">
              <div className="relative">
                <img
                  src={vaaniiPersona}
                  alt="Vaanii"
                  className="h-10 w-10 rounded-full object-cover border-2 border-primary/20"
                />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full border-2 border-card bg-[color:var(--sage)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">{userName}</div>
                <div className="text-xs text-muted-foreground">Online</div>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-1">
            <button
              onClick={() => setActiveTab("chat")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                activeTab === "chat"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              Chat
            </button>
            <button
              onClick={() => navigate({ to: "/voice" })}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <Mic width={18} height={18} aria-hidden="true" />
              Voice Chat
            </button>
            <PricingDialog
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              Pricing
            </PricingDialog>
            <button
              onClick={() => navigate({ to: "/my-chart" })}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M3 12h18M12 3v18M12 12l-4 4M12 12l4 4M12 12l-4-4M12 12l4-4" />
              </svg>
              My Chart
            </button>
            <button
              onClick={() => navigate({ to: "/reports" })}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
            >
              <FileText size={18} aria-hidden="true" />
              Reports
            </button>
            <VedicTarotNavButton
              active={activeTab === "tarot"}
              onClick={() => setActiveTab("tarot")}
            />
            <FreeToolsNavButton
              active={activeTab === "free-tools"}
              onClick={() => setActiveTab("free-tools")}
            />
            <button
              onClick={() => setActiveTab("more")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                activeTab === "more"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="1" />
                <circle cx="12" cy="5" r="1" />
                <circle cx="12" cy="19" r="1" />
              </svg>
              More
            </button>
          </nav>

          {/* User profile */}
          <div className="px-4 py-4 border-t border-border">
            <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-background/50">
              <div className="relative">
                <img
                  src={vaaniiPersona}
                  alt="Vaanii"
                  className="h-10 w-10 rounded-full object-cover border-2 border-primary/20"
                />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full border-2 border-card bg-[color:var(--sage)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">Vaanii AI</div>
                <div className="text-xs text-muted-foreground">Online</div>
              </div>
            </div>
          </div>
        </aside>

        {/* Daily prediction notification */}
        {showWelcomePopup && (
          <div className="fixed top-20 right-4 z-50 w-80">
            <div className="relative rounded-2xl border border-border bg-card shadow-lg overflow-hidden">
              <button
                onClick={handlePopupClose}
                aria-label="Close"
                className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/70 text-muted-foreground hover:text-foreground z-10"
              >
                ×
              </button>
              <div className="flex items-start gap-3 p-4">
                <div className="relative shrink-0">
                  <div className="absolute inset-0 -m-1 rounded-full bg-primary/25 blur-md" />
                  <img
                    src={vaaniiPersona}
                    alt="Vaanii, AI astrologer"
                    className="relative h-12 w-12 rounded-full border-2 border-background object-cover shadow-lg"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center rounded-full border-2 border-card bg-[color:var(--sage)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] uppercase tracking-widest text-primary mb-1">
                    Vaanii AI
                  </div>
                  <div className="font-display text-base text-foreground mb-1"></div>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-2">
                    Hey {userName}! Your{" "}
                    <span className="font-medium text-primary">{todayDate}</span> prediction are
                    ready.
                  </p>
                  <button
                    onClick={handleDailyPredictionClick}
                    className="text-xs text-primary hover:underline font-medium"
                  >
                    Click here to see your today prediction
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Coming soon popup */}
        {showComingSoonPopup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
            <div className="relative w-80 rounded-2xl border border-border bg-card shadow-lg overflow-hidden">
              <button
                onClick={() => setShowComingSoonPopup(false)}
                aria-label="Close"
                className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/70 text-muted-foreground hover:text-foreground z-10"
              >
                ×
              </button>
              <div className="flex flex-col items-center gap-3 p-6 text-center">
                <div className="text-4xl">📅</div>
                <div className="text-[10px] uppercase tracking-widest text-primary">
                  Coming Soon
                </div>
                <h3 className="font-display text-xl text-foreground">Calendar Feature</h3>
                <p className="text-sm text-muted-foreground">
                  Track important astrological dates, transits, and events. Stay tuned for this
                  exciting feature!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Settings popup */}
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
            <div className="relative w-full max-w-md rounded-2xl border border-border bg-card shadow-lg overflow-hidden">
              <button
                onClick={() => setShowSettings(false)}
                aria-label="Close"
                className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/70 text-muted-foreground hover:text-foreground z-10"
              >
                ×
              </button>
              <div className="p-6">
                <h3 className="font-display text-2xl text-foreground mb-6">Settings</h3>
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-border bg-background/50">
                    <div className="text-sm text-muted-foreground mb-1">Name</div>
                    <div className="font-medium text-foreground">{userName}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-border bg-background/50">
                    <div className="text-sm text-muted-foreground mb-1">Email</div>
                    <div className="font-medium text-foreground">{userEmail}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-border bg-background/50">
                    <div className="text-sm text-muted-foreground mb-1">Credits Remaining</div>
                    <div className="font-medium text-primary text-xl">{questionsRemaining}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-border bg-background/50">
                    <div className="text-sm text-muted-foreground mb-1">Current Plan</div>
                    <div className="font-medium text-foreground">Free Plan</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main content */}
        <div className="flex-1 flex flex-col">
          {/* Header */}
          <header className="sticky top-0 z-40 flex items-center justify-between px-4 py-3 border-b border-border bg-card/95 backdrop-blur-md">
            <button
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open navigation"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/80 text-muted-foreground hover:text-foreground transition-colors md:hidden"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 12h18M3 6h18M3 18h18" />
              </svg>
            </button>
            <Link to="/" className="flex items-center gap-2 md:hidden">
              <img src={brandIcon} alt="" width={24} height={24} className="h-6 w-6" />
              <span className="font-display text-base text-foreground">
                Astro<span className="text-primary">Vaanii</span>
              </span>
            </Link>
            <button
              onClick={() => {
                setIsSidebarOpen(false);
                void handleSignOut();
              }}
              className="ml-auto text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Log out
            </button>
          </header>

          {/* Content area */}
          <div
            className={`flex-1 overflow-y-auto flex flex-col items-center px-4 py-8 sm:px-6 ${
              activeTab === "tarot" ? "justify-start" : "justify-center"
            }`}
          >
            {activeTab === "chat" && (
              <div className="w-full max-w-3xl">
                {/* Welcome message */}
                <div className="text-center mb-8">
                  <h2 className="font-display text-3xl text-foreground sm:text-4xl md:text-5xl">
                    What do you want to know?
                  </h2>
                  <p className="mt-3 text-sm text-muted-foreground">
                    Welcome, {userName} — answers grounded in your Vedic birth chart
                  </p>
                </div>

                {/* Daily free question */}
                <div className="mb-6 rounded-2xl border border-gold/40 bg-gold/10 p-4">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl leading-none">🎁</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-primary">
                        Daily Free Question
                      </p>
                      {hasCredits ? (
                        <p className="mt-1.5 text-sm text-foreground">
                          You have{" "}
                          <span className="font-semibold">
                            {questionsRemaining} credit{questionsRemaining !== 1 ? "s" : ""}
                          </span>{" "}
                          remaining — please use your credits first.
                        </p>
                      ) : canClaimFree ? (
                        <>
                          <p className="mt-1.5 text-sm text-foreground">
                            You're out of credits — claim your free daily question and ask
                            Vaanii anything.
                          </p>
                          <button
                            type="button"
                            onClick={handleClaimFreeQuestion}
                            className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-md shadow-primary/25 transition-opacity hover:opacity-90"
                          >
                            Claim free question
                          </button>
                        </>
                      ) : (
                        <p className="mt-1.5 text-sm text-foreground">
                          Today's free question is used. Come back tomorrow for a new one.
                        </p>
                      )}
                      <p className="mt-2.5 text-xs text-muted-foreground">
                        Next free question in{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {mounted ? countdown : "--:--:--"}
                        </span>{" "}
                        (refreshes daily at 12 AM)
                      </p>
                    </div>
                  </div>
                </div>

                {/* Input area */}
                <div className="relative">
                  <div className="rounded-3xl border border-border bg-card/80 p-2 shadow-lg shadow-primary/10 transition-all focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/10">
                    <textarea
                      rows={4}
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyPress}
                      placeholder={`Ask about ${displayWord}`}
                      className="w-full resize-none bg-transparent px-4 pt-4 pb-2 text-base text-foreground placeholder:text-muted-foreground/60 outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2 px-2 pb-2">
                      <div className="flex items-center overflow-hidden rounded-full border border-gold/50 bg-gold/15 text-[11px] font-semibold uppercase tracking-wider">
                        <span className="px-3 py-1.5 text-foreground/80">
                          {questionsRemaining} question{questionsRemaining !== 1 ? "s" : ""} left
                        </span>
                        <PricingDialog className="border-l border-gold/50 px-3 py-1.5 text-primary transition-colors hover:bg-gold/20">
                          Buy more
                        </PricingDialog>
                      </div>
                      <button
                        onClick={handleSendMessage}
                        disabled={!inputValue.trim()}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        aria-label="Send message"
                      >
                        <ArrowUp className="h-5 w-5" />
                      </button>
                    </div>
                  </div>

                  {/* Suggested prompts */}
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {suggestedQuestions.map((question) => (
                      <button
                        key={question}
                        type="button"
                        onClick={() => askAboutDasha(question)}
                        className="rounded-2xl border border-border bg-card/60 px-5 py-4 text-left font-display text-base leading-snug text-foreground transition-colors hover:border-primary/40 hover:bg-card sm:text-lg"
                      >
                        {question}
                      </button>
                    ))}
                  </div>

                  {currentDasha && (
                    <>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Your Current Dasha</p>
                        <p className="mt-2 font-display text-lg text-foreground">
                          {currentDasha.mahadasha.planet} Mahadasha <span className="text-primary">&rarr;</span> {currentDasha.antardasha.planet} Antardasha
                        </p>
                        <button
                          type="button"
                          onClick={() => askAboutDasha(`Explain my ${currentDasha.mahadasha.planet} Mahadasha and ${currentDasha.antardasha.planet} Antardasha in my birth chart.`)}
                          className="mt-3 text-sm font-medium text-primary hover:underline"
                        >
                          View what this means &rarr;
                        </button>
                      </section>

                      {upcomingAntardasha && (
                        <section className="rounded-2xl border border-border bg-card/80 p-4 text-left">
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Coming Up</p>
                          <p className="mt-2 font-display text-lg text-foreground">{upcomingAntardasha.planet} Antardasha</p>
                          <p className="mt-1 text-xs text-muted-foreground">{formatDashaDate(upcomingAntardasha.start)} to {formatDashaDate(upcomingAntardasha.end)}</p>
                          <button
                            type="button"
                            onClick={() => askAboutDasha(`What should I understand about my upcoming ${upcomingAntardasha.planet} Antardasha from ${formatDashaDate(upcomingAntardasha.start)} to ${formatDashaDate(upcomingAntardasha.end)}?`)}
                            className="mt-3 text-sm font-medium text-primary hover:underline"
                          >
                            Learn more &rarr;
                          </button>
                        </section>
                      )}
                    </div>

                    {/* Important astro timings */}
                    <section className="mt-4 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                        Important Astro Timings
                      </p>
                      <ul className="mt-2.5 space-y-1.5 text-sm text-foreground">
                        <li className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                          <span>
                            Current {currentDasha.antardasha.planet} Antardasha ends{" "}
                            {formatDashaDate(currentDasha.antardasha.end)} —{" "}
                            <span className="font-semibold">{daysLeftInAntardasha} day{daysLeftInAntardasha !== 1 ? "s" : ""} left</span>
                          </span>
                        </li>
                        {upcomingAntardasha && (
                          <li className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--gold)]" />
                            <span>
                              Next shift: <span className="font-semibold">{upcomingAntardasha.planet} Antardasha</span> begins{" "}
                              {formatDashaDate(upcomingAntardasha.start)}
                            </span>
                          </li>
                        )}
                        {nextMahadasha && (
                          <li className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--clay)]" />
                            <span>
                              Next Mahadasha: <span className="font-semibold">{nextMahadasha.mahadasha}</span> begins{" "}
                              {formatDashaDate(nextMahadasha.start)}
                            </span>
                          </li>
                        )}
                      </ul>
                    </section>
                    </>
                  )}
                </div>

                {/* Reports promo */}
                <div className="mt-10 w-full">
                  <h3 className="text-center font-display text-2xl text-foreground">
                    In-Depth Astrology Reports
                  </h3>
                  <p className="mt-1 text-center text-sm text-muted-foreground">
                    Personalized deep-dive reports crafted from your birth chart
                  </p>
                  <div className="mt-5 grid gap-4 sm:grid-cols-3">
                    {[
                      {
                        title: "Relationship Report",
                        label: "Love & connection",
                        image: relationshipReportImage,
                        alt: "Woman looking at a star-filled sky",
                      },
                      {
                        title: "Wealth Report",
                        label: "Money & career",
                        image: wealthReportImage,
                        alt: "Treasure chest filled with currency and leaves",
                      },
                      {
                        title: "Personal Report",
                        label: "Life & purpose",
                        image: personalReportImage,
                        alt: "Person walking through a timeline beneath a clock",
                      },
                    ].map((report) => (
                      <Link
                        key={report.title}
                        to="/reports"
                        className="group overflow-hidden rounded-2xl border border-border bg-card/80 transition-all hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10"
                      >
                        <img
                          src={report.image}
                          alt={report.alt}
                          className="h-36 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="p-3">
                          <div className="font-display text-base text-foreground">
                            {report.title}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {report.label}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                  <div className="mt-4 text-center">
                    <Link
                      to="/reports"
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      Explore all reports &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "free-tools" && <FreeTools />}

            {activeTab === "tarot" && <VedicTarotReading />}

            {activeTab === "more" && (
              <div className="w-full max-w-md">
                <div className="text-center mb-8">
                  <h2 className="font-display text-3xl text-primary mb-2">More Options</h2>
                  <p className="text-muted-foreground">Additional features and settings</p>
                </div>
                <div className="space-y-3">
                  <button
                    onClick={() => navigate({ to: "/my-chart" })}
                    className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border bg-card/80 hover:bg-card transition-all"
                  >
                    <span className="text-2xl">📊</span>
                    <div className="text-left flex-1">
                      <div className="font-medium text-foreground">View Birth Chart</div>
                      <div className="text-sm text-muted-foreground">
                        See your detailed astrological chart
                      </div>
                    </div>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-muted-foreground"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  <button
                    onClick={() => setShowComingSoonPopup(true)}
                    className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border bg-card/80 hover:bg-card transition-all"
                  >
                    <span className="text-2xl">📅</span>
                    <div className="text-left flex-1">
                      <div className="font-medium text-foreground">Calendar</div>
                      <div className="text-sm text-muted-foreground">
                        View important astrological dates
                      </div>
                    </div>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-muted-foreground"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  <button
                    onClick={() => setShowSettings(true)}
                    className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border bg-card/80 hover:bg-card transition-all"
                  >
                    <span className="text-2xl">⚙️</span>
                    <div className="text-left flex-1">
                      <div className="font-medium text-foreground">Settings</div>
                      <div className="text-sm text-muted-foreground">Account and app settings</div>
                    </div>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-muted-foreground"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  <button
                    onClick={() => (window.location.href = "mailto:hi@astrovaanii.in")}
                    className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border bg-card/80 hover:bg-card transition-all"
                  >
                    <span className="text-2xl">❓</span>
                    <div className="text-left flex-1">
                      <div className="font-medium text-foreground">Help & Support</div>
                      <div className="text-sm text-muted-foreground">hi@astrovaanii.in</div>
                    </div>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="text-muted-foreground"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <footer className="border-t border-border/60 px-6 py-3 text-center">
            <span className="text-[11px] font-medium uppercase tracking-[0.25em] text-muted-foreground/50">
              Most Trusted Vedic Astrology Platform
            </span>
          </footer>
        </div>
      </div>
    </main>
  );
}

function formatDashaDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}
