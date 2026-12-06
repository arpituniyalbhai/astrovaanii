import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { z } from "zod";
import { auth, onUserDoc, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { clearAppStorage } from "@/lib/session";
import vaaniiPersona from "@/assets/vaanii-persona.jpg";
import brandIcon from "@/assets/astrovaanii-logo.png";
import { VaaniiLoadingAnimation } from "@/components/VaaniiLoadingAnimation";
import { PricingDialog } from "@/components/PricingDialog";
import { AstrologyHighlightedText } from "@/components/AstrologyHighlightedText";

const chatSearchSchema = z.object({
  question: z.string().optional(),
  draft: z.string().optional(),
  conversation: z.string().optional(),
});

export const Route = createFileRoute("/chat")({
  validateSearch: chatSearchSchema,
  head: () => ({
    meta: [
      { title: "Chat with Vaanii AI — AstroVaanii" },
      { name: "description", content: "Chat with your personal AI astrologer for personalized readings." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ChatPage,
});

interface Message {
  id: string;
  type: "user" | "bot";
  content: string;
  reasoning?: string;
  timestamp: Date;
}

interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}

const STORAGE_KEY = "vaanii_conversations";
const RATINGS_KEY = "vaanii_ratings";
const BOOKMARKS_KEY = "vaanii_bookmarks";
const DAILY_FREE_KEY = "vaanii_daily_free";
const FREE_CLAIM_KEY = "vaanii_free_claimed";

function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hasFreeClaimToday() {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(FREE_CLAIM_KEY) === localTodayKey();
  } catch {
    return false;
  }
}

interface Bookmark {
  id: string;
  question: string;
  answer: string;
  createdAt: number;
}

interface HistoryItem {
  id: string;
  question: string;
  dateLabel: string;
  creditsAfter: number | null;
}

function ChatPage() {
  const navigate = useNavigate();
  const { question: initialQuestion, draft: initialDraft, conversation: initialConversation } = useSearch({ from: "/chat" });


  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const activeMessageRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isSendingRef = useRef(false);
  const currentQuestionRef = useRef(initialQuestion);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [ratings, setRatings] = useState<Record<string, "up" | "down">>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(RATINGS_KEY) || "{}");
    } catch {
      return {};
    }
  });
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || "[]");
    } catch {
      return [];
    }
  });
  const [sidebarView, setSidebarView] = useState<"chats" | "saved" | "history">("chats");
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const voiceSupported =
    typeof window !== "undefined" &&
    !!(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );

  const [followUpSuggestions, setFollowUpSuggestions] = useState<Record<string, string[]>>({});
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;

  async function generateFollowUps(question: string, answer: string): Promise<string[]> {
    try {
      const res = await fetch("/api/follow-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, answer }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.questions)) {
          return data.questions.slice(0, 2);
        }
      }
    } catch {}
    return [];
  }
  
  const [userName, setUserName] = useState(() => {
    if (typeof window !== "undefined") {
      const local = JSON.parse(localStorage.getItem('userData') || '{}');
      return local.name || "User";
    }
    return "User";
  });
  const [questionsRemaining, setQuestionsRemaining] = useState(0);
  const userNameRef = useRef(userName);
  userNameRef.current = userName;
  const [showCreditPopup, setShowCreditPopup] = useState(false);

  useEffect(() => {
    const local = JSON.parse(localStorage.getItem('userData') || '{}');
    const email = auth.currentUser?.email || local.email;
    if (email) {
      const unsub = onUserDoc(email, (data) => {
        if (data) {
          setUserName((data.name as string) || "User");
          setQuestionsRemaining((data.questionsRemaining as number) ?? 0);
        }
      });
      return unsub;
    }
    if (local.name) setUserName(local.name);
  }, []);

  const scrollActiveMessageToTop = (behavior: ScrollBehavior = "auto") => {
    const message = activeMessageRef.current;
    const container = messagesContainerRef.current;
    if (!message || !container) return;

    const containerTop = container.getBoundingClientRect().top;
    const messageTop = message.getBoundingClientRect().top;
    const targetTop = container.scrollTop + messageTop - containerTop - 12;

    container.scrollTo({ top: Math.max(0, targetTop), behavior });
  };

  useLayoutEffect(() => {
    if (!activeMessageId) return;
    scrollActiveMessageToTop();

    // A second pass accounts for the typing row and mobile viewport settling.
    const frame = requestAnimationFrame(() => scrollActiveMessageToTop());
    const timeout = window.setTimeout(() => scrollActiveMessageToTop(), 80);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [activeMessageId, messages.length]);

  // Scroll to bottom when keyboard opens
  useEffect(() => {
    let initialHeight = window.innerHeight;
    
    const handleInputFocus = () => {
      // Keep the newest question visible above the mobile keyboard.
      scrollActiveMessageToTop("auto");
      
      // Then keep trying as keyboard animates
      let count = 0;
      const interval = setInterval(() => {
        scrollActiveMessageToTop("auto");
        count++;
        if (count > 10) clearInterval(interval);
      }, 100);
      
      setTimeout(() => clearInterval(interval), 1500);
    };

    const handleResize = () => {
      const currentHeight = window.innerHeight;
      // If height decreased significantly, keyboard opened
      if (currentHeight < initialHeight * 0.85) {
        scrollActiveMessageToTop("auto");
      }
      initialHeight = currentHeight;
    };

    inputRef.current?.addEventListener('focus', handleInputFocus);
    window.addEventListener('resize', handleResize);
    
    return () => {
      inputRef.current?.removeEventListener('focus', handleInputFocus);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const saveConversations = (convs: Conversation[]) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(convs));
  };

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const convs: Conversation[] = JSON.parse(stored);
        setConversations(convs);
      } catch {}
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(RATINGS_KEY, JSON.stringify(ratings));
  }, [ratings]);

  useEffect(() => {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
  }, [bookmarks]);

  useEffect(() => {
    return () => recognitionRef.current?.stop();
  }, []);

  const loadHistory = async () => {
    const email =
      auth.currentUser?.email ||
      JSON.parse(localStorage.getItem("userData") || "{}").email;
    if (!email) {
      setHistoryLoaded(true);
      return;
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "Users", email.replace(/\./g, ","), "questions"),
          orderBy("askedAt", "desc"),
        ),
      );
      setHistoryItems(
        snap.docs.map((d) => {
          const data = d.data();
          const raw = data.askedAt;
          const date = raw?.toDate ? raw.toDate() : new Date(raw);
          return {
            id: d.id,
            question: typeof data.question === "string" ? data.question : "",
            dateLabel: Number.isNaN(date.getTime())
              ? ""
              : date.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }),
            creditsAfter:
              typeof data.creditsRemainingAfter === "number"
                ? data.creditsRemainingAfter
                : null,
          };
        }),
      );
    } catch (err) {
      console.error("Failed to load reading history:", err);
    } finally {
      setHistoryLoaded(true);
    }
  };

  useEffect(() => {
    if (sidebarView === "history" && !historyLoaded) {
      void loadHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarView]);

  const toggleVoiceInput = () => {
    const SR =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) return;

    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new (SR as new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    })();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (e) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      setInputValue(transcript);
    };
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  // Open a specific saved conversation (e.g. linked from a tool reading page).
  const openedConversationRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialConversation || openedConversationRef.current === initialConversation) return;
    if (!conversations.some((c) => c.id === initialConversation)) return;
    openedConversationRef.current = initialConversation;
    switchConversation(initialConversation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConversation, conversations]);

  useEffect(() => {
    if (messages.length === 0 || !activeConversationId) return;
    const title = messages[0].content.slice(0, 50) + (messages[0].content.length > 50 ? "..." : "");
    setConversations((prev) => {
      const exists = prev.find((c) => c.id === activeConversationId);
      let updated: Conversation[];
      if (exists) {
        updated = prev.map((c) =>
          c.id === activeConversationId ? { ...c, messages, title, updatedAt: Date.now() } : c
        );
      } else {
        updated = [...prev, { id: activeConversationId, title, messages, updatedAt: Date.now() }];
      }
      saveConversations(updated);
      return updated;
    });
  }, [messages, activeConversationId]);

  const startNewChat = () => {
    setMessages([]);
    setActiveMessageId(null);
    setActiveConversationId(null);
    setIsSidebarOpen(false);
  };

  const switchConversation = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    if (conv) {
      setMessages(conv.messages);
      setActiveMessageId(null);
      setActiveConversationId(id);
    }
    setIsSidebarOpen(false);
  };

  const deleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = conversations.filter((c) => c.id !== id);
    setConversations(updated);
    saveConversations(updated);
    if (activeConversationId === id) {
      setMessages([]);
      setActiveMessageId(null);
      setActiveConversationId(null);
    }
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

  function stripMarkdown(text: string): string {
    return text
      .replace(/#{1,6}\s/g, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/\*(.+?)\*/g, "$1")
      .replace(/`{1,3}[^`]*`{1,3}/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/>\s/g, "")
      .replace(/^\s*[-*+]\s/gm, "  - ")
      .replace(/^\s*\d+\.\s/gm, "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const streamToVaanii = async (
    content: string,
    history: Message[],
    conversationId: string,
    onToken: (full: string, reasoning: string) => void
  ): Promise<void> => {
    const local = JSON.parse(localStorage.getItem("userData") || "{}");
    const chatMessages: { role: "user" | "assistant"; content: string }[] = [
      ...history.slice(-10).map((m) => ({
        role: (m.type === "user" ? "user" : "assistant") as "user" | "assistant",
        content: m.content,
      })),
      { role: "user" as const, content },
    ];
    const userDetails: Record<string, unknown> = {};
    if (local.dob) userDetails.dob = local.dob;
    if (local.timeOfBirth) userDetails.timeOfBirth = local.timeOfBirth;
    if (local.location) userDetails.location = local.location;
    if (local.gender) userDetails.gender = local.gender;

    const email = auth.currentUser?.email || JSON.parse(localStorage.getItem('userData') || '{}').email;

    let isFreeRequest = false;
    try {
      if (questionsRemaining <= 0 && hasFreeClaimToday()) {
        isFreeRequest = true;
        localStorage.removeItem(FREE_CLAIM_KEY);
        const today = localTodayKey();
        localStorage.setItem(
          DAILY_FREE_KEY,
          JSON.stringify({ day: today, used: true }),
        );
      }
    } catch {}

    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: chatMessages,
        chart: local.chart || undefined,
        userName: userNameRef.current,
        userDetails: Object.keys(userDetails).length ? userDetails : undefined,
        email,
        conversationId,
        isFree: isFreeRequest || undefined,
      }),
    });

    if (res.status === 402) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error === "NO_CREDITS" ? "NO_CREDITS" : `Stream error ${res.status}`);
    }

    if (!res.ok) {
      throw new Error(`Stream error ${res.status}`);
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";
    let fullReasoning = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const part of parts) {
        const lines = part.split("\n");
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;

          try {
            const json = JSON.parse(data);
            const choice = json.choices?.[0];
            const delta = choice?.delta;
            const message = choice?.message;
            // With reasoning_format: "parsed", reasoning might be in message.reasoning or delta.reasoning
            // Content is in delta.content
            const content = delta?.content;
            const reasoning = delta?.reasoning || message?.reasoning;
            if (content) {
              full += content;
            }
            if (reasoning && !fullReasoning.includes(reasoning)) {
              fullReasoning += reasoning;
            }
            onToken(full, fullReasoning);
          } catch (e) {
            console.error("Error parsing stream data:", data, e);
          }
        }
      }
    }
  };

  useEffect(() => {
    if (!initialDraft) return;
    setInputValue(initialDraft);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [initialDraft]);

  useEffect(() => {
    if (!initialQuestion) return;
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    currentQuestionRef.current = initialQuestion;

    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content: initialQuestion,
      timestamp: new Date(),
    };
    const convId = Date.now().toString();
    setActiveConversationId(convId);
    setActiveMessageId(userMessage.id);
    setMessages([userMessage]);

    setIsTyping(true);
    const botIdRef = { current: null as string | null };

    streamToVaanii(initialQuestion, [], convId, (full, reasoning) => {
      if (!botIdRef.current) {
        botIdRef.current = (Date.now() + 1).toString();
        setIsTyping(false);
        setMessages((prev) => [
          ...prev,
          { id: botIdRef.current!, type: "bot", content: stripMarkdown(full), reasoning, timestamp: new Date() },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) => m.id === botIdRef.current ? { ...m, content: stripMarkdown(full), reasoning } : m)
        );
      }
    }).then(() => {
      console.log("Stream completed successfully");
      isSendingRef.current = false;
      const lastBotMsg = messagesRef.current.filter(m => m.type === "bot").at(-1);
      const lastUserMsg = messagesRef.current.filter(m => m.type === "user").at(-1);
      if (lastBotMsg && lastUserMsg) {
        generateFollowUps(lastUserMsg.content, lastBotMsg.content).then(suggestions => {
          if (suggestions.length) {
            setFollowUpSuggestions(prev => ({ ...prev, [lastBotMsg.id]: suggestions }));
          }
        });
      }
    }).catch((err) => {
      console.error("Chat error:", err);
      isSendingRef.current = false;
      setIsTyping(false);
      const name = userNameRef.current;
      if (err.message === "NO_CREDITS") {
        setShowCreditPopup(true);
        return;
      }
      const errorMsg = `Thank you for your question, ${name}! I'm analyzing your birth chart to provide you with an accurate reading. This may take a moment...`;
      if (botIdRef.current) {
        setMessages((prev) =>
          prev.map((m) => m.id === botIdRef.current ? { ...m, content: errorMsg } : m)
        );
      } else {
        setMessages((prev) => [
          ...prev,
          { id: (Date.now() + 1).toString(), type: "bot", content: errorMsg, timestamp: new Date() },
        ]);
      }
    }).finally(() => {
      console.log("Stream promise resolved (finally)");
      isSendingRef.current = false;
    });
  }, [initialQuestion]);

  const sendQuestion = (content: string, baseMessages: Message[], convId: string) => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;

    if (!activeConversationId) {
      setActiveConversationId(convId);
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content,
      timestamp: new Date(),
    };
    setActiveMessageId(userMessage.id);
    setMessages([...baseMessages, userMessage]);

    currentQuestionRef.current = content;
    setInputValue("");

    const botIdRef = { current: null as string | null };

    setIsTyping(true);
    streamToVaanii(content, baseMessages, convId, (full, reasoning) => {
      if (!botIdRef.current) {
        botIdRef.current = (Date.now() + 1).toString();
        setIsTyping(false);
        setMessages((prev) => [
          ...prev,
          { id: botIdRef.current!, type: "bot", content: stripMarkdown(full), reasoning, timestamp: new Date() },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === botIdRef.current ? { ...m, content: stripMarkdown(full), reasoning } : m))
        );
      }
    })
      .then(() => {
        isSendingRef.current = false;
        const lastBotMsg = messagesRef.current.filter(m => m.type === "bot").at(-1);
        const lastUserMsg = messagesRef.current.filter(m => m.type === "user").at(-1);
        if (lastBotMsg && lastUserMsg) {
          generateFollowUps(lastUserMsg.content, lastBotMsg.content).then(suggestions => {
            if (suggestions.length) {
              setFollowUpSuggestions(prev => ({ ...prev, [lastBotMsg.id]: suggestions }));
            }
          });
        }
      })
      .catch((err) => {
        setIsTyping(false);
        isSendingRef.current = false;
        const name = userNameRef.current;
        if (err.message === "NO_CREDITS") {
          setShowCreditPopup(true);
          return;
        }
        const errorMsg = `I'm sorry, ${name}. I'm having trouble connecting right now. Please try again.`;
        if (botIdRef.current) {
          setMessages((prev) =>
            prev.map((m) => m.id === botIdRef.current ? { ...m, content: errorMsg } : m)
          );
        } else {
          setMessages((prev) => [
            ...prev,
            { id: (Date.now() + 1).toString(), type: "bot", content: errorMsg, timestamp: new Date() },
          ]);
        }
      })
      .finally(() => {
        isSendingRef.current = false;
      });
  };

  const handleSendMessage = () => {
    const content = inputValue.trim();
    if (!content) return;
    if (questionsRemaining <= 0 && !hasFreeClaimToday()) {
      setShowCreditPopup(true);
      return;
    }
    sendQuestion(content, messagesRef.current, activeConversationId || Date.now().toString());
  };

  const handleRegenerate = (botMessageId: string) => {
    if (isSendingRef.current) return;
    const msgs = messagesRef.current;
    const botIndex = msgs.findIndex((m) => m.id === botMessageId);
    if (botIndex <= 0) return;
    const userMsg = msgs[botIndex - 1];
    if (userMsg?.type !== "user") return;
    const base = msgs.slice(0, botIndex - 1);
    sendQuestion(userMsg.content, base, activeConversationId || Date.now().toString());
  };

  const copyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
  };

  const rateMessage = (id: string, rating: "up" | "down") => {
    setRatings((prev) => {
      const next = { ...prev };
      if (next[id] === rating) delete next[id];
      else next[id] = rating;
      return next;
    });
  };

  const findQuestionFor = (botMessageId: string) => {
    const msgs = messagesRef.current;
    const index = msgs.findIndex((m) => m.id === botMessageId);
    for (let i = index - 1; i >= 0; i--) {
      if (msgs[i].type === "user") return msgs[i].content;
    }
    return "";
  };

  const toggleBookmark = (message: Message) => {
    setBookmarks((prev) => {
      if (prev.some((b) => b.id === message.id)) {
        return prev.filter((b) => b.id !== message.id);
      }
      return [
        {
          id: message.id,
          question: findQuestionFor(message.id),
          answer: message.content,
          createdAt: Date.now(),
        },
        ...prev,
      ];
    });
  };

  const deleteBookmark = (id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const shareMessage = async (message: Message) => {
    const question = findQuestionFor(message.id);
    const text = question
      ? `Q: ${question}\n\nA: ${message.content}`
      : message.content;
    if (navigator.share) {
      try {
        await navigator.share({ title: "AstroVaanii reading", text });
        return;
      } catch {
        return;
      }
    }
    await copyMessage(message.id, text);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSendMessage();
    }
  };

  return (
    <main className="relative h-[100dvh] overflow-hidden bg-background grain">
      <div className="orb h-[420px] w-[420px] bg-[color:var(--gold)] -left-32 -top-24" />
      <div className="orb h-[360px] w-[360px] bg-[color:var(--clay)] -right-24 bottom-0 opacity-40" />

      <div className="relative z-10 flex h-[100dvh]">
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
              <span className="font-display text-lg">Astro<span className="text-primary">Vaanii</span></span>
              <button onClick={() => setIsSidebarOpen(false)} className="text-muted-foreground hover:text-foreground">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <button
              onClick={startNewChat}
              className="mx-4 mt-4 w-[calc(100%-32px)] flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium bg-primary text-primary-foreground"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Chat
            </button>

            <SidebarTabs
              view={sidebarView}
              onChange={setSidebarView}
              savedCount={bookmarks.length}
            />

            <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
              {sidebarView === "chats" && (
                <>
                  {conversations.length === 0 && (
                    <p className="text-xs text-muted-foreground px-3">No recent chats</p>
                  )}
                  {[...conversations]
                    .sort((a, b) => b.updatedAt - a.updatedAt)
                    .slice(0, 20)
                    .map((conv) => (
                      <div
                        key={conv.id}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                          conv.id === activeConversationId
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                        }`}
                      >
                        <button
                          onClick={() => switchConversation(conv.id)}
                          className="flex items-center gap-3 flex-1 text-left truncate"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                          </svg>
                          <span className="truncate">{conv.title}</span>
                        </button>
                        <button
                          onClick={(e) => deleteConversation(conv.id, e)}
                          className="shrink-0 text-muted-foreground hover:text-red-500 transition-colors"
                          aria-label="Delete conversation"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </div>
                    ))}
                </>
              )}
              {sidebarView === "saved" && (
                <SavedList
                  bookmarks={bookmarks}
                  copiedId={copiedId}
                  onCopy={(id, text) => void copyMessage(id, text)}
                  onDelete={deleteBookmark}
                  onReuse={(q) => {
                    setInputValue(q);
                    inputRef.current?.focus();
                  }}
                />
              )}
              {sidebarView === "history" && (
                <HistoryList
                  items={historyItems}
                  loaded={historyLoaded}
                  onReuse={(q) => {
                    setInputValue(q);
                    inputRef.current?.focus();
                  }}
                />
              )}
            </nav>

            <div className="px-4 py-4 border-t border-border">
              <button
                onClick={() => {
                  setIsSidebarOpen(false);
                  void handleSignOut();
                }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-muted-foreground hover:bg-background/50 hover:text-foreground"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Sign out
              </button>
            </div>
          </aside>

          {/* Desktop sidebar */}
          <aside className="hidden md:flex w-64 flex-col border-r border-border bg-card/60 backdrop-blur-md">
            <div className="flex items-center gap-3 px-6 py-5 border-b border-border">
              <img src={brandIcon} alt="" width={32} height={32} className="h-8 w-8" />
              <span className="font-display text-lg">Astro<span className="text-primary">Vaanii</span></span>
            </div>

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

            <button
              onClick={startNewChat}
              className="mx-4 mt-2 flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium bg-primary text-primary-foreground"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Chat
            </button>

            <SidebarTabs
              view={sidebarView}
              onChange={setSidebarView}
              savedCount={bookmarks.length}
            />

            <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
              {sidebarView === "chats" && (
                <>
                  {conversations.length === 0 && (
                    <p className="text-xs text-muted-foreground px-3">No recent chats</p>
                  )}
                  {[...conversations]
                    .sort((a, b) => b.updatedAt - a.updatedAt)
                    .slice(0, 20)
                    .map((conv) => (
                      <div
                        key={conv.id}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                          conv.id === activeConversationId
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                        }`}
                      >
                        <button
                          onClick={() => switchConversation(conv.id)}
                          className="flex items-center gap-3 flex-1 text-left truncate"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                          </svg>
                          <span className="truncate">{conv.title}</span>
                        </button>
                        <button
                          onClick={(e) => deleteConversation(conv.id, e)}
                          className="shrink-0 text-muted-foreground hover:text-red-500 transition-colors"
                          aria-label="Delete conversation"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </div>
                    ))}
                </>
              )}
              {sidebarView === "saved" && (
                <SavedList
                  bookmarks={bookmarks}
                  copiedId={copiedId}
                  onCopy={(id, text) => void copyMessage(id, text)}
                  onDelete={deleteBookmark}
                  onReuse={(q) => {
                    setInputValue(q);
                    inputRef.current?.focus();
                  }}
                />
              )}
              {sidebarView === "history" && (
                <HistoryList
                  items={historyItems}
                  loaded={historyLoaded}
                  onReuse={(q) => {
                    setInputValue(q);
                    inputRef.current?.focus();
                  }}
                />
              )}
            </nav>
          </aside>

        {/* Main content */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Header */}
          <header className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-border bg-card/40 backdrop-blur-md relative z-10">
            <div className="flex items-center gap-3 md:hidden">
              <button onClick={() => setIsSidebarOpen(true)} className="text-muted-foreground hover:text-foreground">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 12h18M3 6h18M3 18h18" />
                </svg>
              </button>
              <img src={brandIcon} alt="" width={28} height={28} className="h-7 w-7" />
              <span className="font-display text-base">Astro<span className="text-primary">Vaanii</span></span>
            </div>
            <div className="ml-auto flex items-center gap-4">
              <button
                onClick={() => navigate({ to: "/dashboard" })}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Back to Dashboard
              </button>
              <button
                onClick={() => void handleSignOut()}
                className="hidden md:inline-flex text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Log out
              </button>
            </div>
          </header>

          {/* Chat area */}
          <div className="flex-1 flex flex-col overflow-hidden min-h-0 md:p-5">
            
            {/* Desktop: white card container wrapping everything */}
            <div className="flex-1 flex flex-col overflow-hidden min-h-0 md:bg-card/80 md:rounded-2xl md:border md:border-border md:shadow-sm">
              
              {/* Credits remaining */}
              <div className="flex-shrink-0 px-4 pt-4 pb-2 flex justify-start md:px-8 md:pt-5">
                <div className={`rounded-full px-4 py-1.5 ${questionsRemaining <= 0 ? "bg-red-50 border border-red-200" : "bg-amber-50 border border-amber-200"}`}>
                  <span className={`text-sm font-medium ${questionsRemaining <= 0 && !hasFreeClaimToday() ? "text-red-500" : "text-amber-600"}`}>
                    {questionsRemaining <= 0
                      ? hasFreeClaimToday()
                        ? "1 free question available"
                        : "No credits left"
                      : `${questionsRemaining} credit${questionsRemaining !== 1 ? 's' : ''} remaining`}
                  </span>
                </div>
              </div>

              {/* Messages */}
              <div
                ref={messagesContainerRef}
                className="flex-1 w-full overflow-y-auto space-y-5 px-4 md:px-8 min-h-0"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {messages.map((message) => (
                  <div
                    key={message.id}
                    ref={message.id === activeMessageId ? activeMessageRef : undefined}
                    className="mx-auto flex w-full scroll-mt-3 flex-col md:max-w-6xl"
                  >
                    <div className={`flex gap-3 ${message.type === "user" ? "items-end justify-end md:pr-16" : "items-start justify-start md:pl-8"}`}>
                      {message.type === "bot" && (
                        <img
                          src={vaaniiPersona}
                          alt="Vaanii"
                          className="h-8 w-8 rounded-full object-cover border border-border shrink-0 self-start mt-1"
                        />
                      )}
                      <div
                        className={`max-w-[85%] md:w-fit md:max-w-[39rem] rounded-2xl px-4 py-3 text-sm sm:text-[15px] md:text-sm leading-7 md:leading-6 ${
                          message.type === "bot"
                            ? "rounded-tl-sm bg-background text-foreground border border-border/40 shadow-sm"
                            : "rounded-tr-sm bg-primary text-primary-foreground"
                        }`}
                      >
                        {message.type === "bot" ? (
                          <div className="space-y-3">
                            {message.reasoning && (
                              <div className="text-xs text-muted-foreground/60 whitespace-pre-wrap leading-relaxed">
                                {message.reasoning}
                              </div>
                            )}
                            {formatAssistantContent(message.content).map((paragraph, i) => (
                              <p key={i} className="whitespace-pre-wrap">
                                <AstrologyHighlightedText text={paragraph} />
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className="whitespace-pre-wrap">{message.content}</span>
                        )}
                      </div>
                    </div>

                    {/* Message actions */}
                    {message.type === "bot" && message.content && (
                      <div className="mt-2 ml-11 flex items-center gap-0.5 text-muted-foreground">
                        <button
                          onClick={() => void copyMessage(message.id, message.content)}
                          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground"
                          aria-label={copiedId === message.id ? "Copied" : "Copy answer"}
                          title={copiedId === message.id ? "Copied" : "Copy answer"}
                        >
                          {copiedId === message.id ? (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          ) : (
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="9" y="9" width="13" height="13" rx="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          )}
                        </button>
                        <button
                          onClick={() => handleRegenerate(message.id)}
                          disabled={isSendingRef.current}
                          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground disabled:opacity-40"
                          aria-label="Regenerate answer"
                          title="Regenerate"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="23 4 23 10 17 10" />
                            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                          </svg>
                        </button>
                        <button
                          onClick={() => rateMessage(message.id, "up")}
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground ${
                            ratings[message.id] === "up" ? "text-primary" : ""
                          }`}
                          aria-label="Good answer"
                          aria-pressed={ratings[message.id] === "up"}
                          title="Good answer"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill={ratings[message.id] === "up" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                            <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
                          </svg>
                        </button>
                        <button
                          onClick={() => rateMessage(message.id, "down")}
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground ${
                            ratings[message.id] === "down" ? "text-primary" : ""
                          }`}
                          aria-label="Bad answer"
                          aria-pressed={ratings[message.id] === "down"}
                          title="Bad answer"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill={ratings[message.id] === "down" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                            <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17" />
                          </svg>
                        </button>
                        <button
                          onClick={() => toggleBookmark(message)}
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground ${
                            bookmarks.some((b) => b.id === message.id) ? "text-primary" : ""
                          }`}
                          aria-label={bookmarks.some((b) => b.id === message.id) ? "Remove bookmark" : "Save reading"}
                          aria-pressed={bookmarks.some((b) => b.id === message.id)}
                          title={bookmarks.some((b) => b.id === message.id) ? "Saved — click to remove" : "Save reading"}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill={bookmarks.some((b) => b.id === message.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                          </svg>
                        </button>
                        <button
                          onClick={() => void shareMessage(message)}
                          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-background hover:text-foreground"
                          aria-label="Share reading"
                          title="Share"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="18" cy="5" r="3" />
                            <circle cx="6" cy="12" r="3" />
                            <circle cx="18" cy="19" r="3" />
                            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                          </svg>
                        </button>
                      </div>
                    )}

                    {/* Follow-up suggestions */}
                    {message.type === "bot" && followUpSuggestions[message.id]?.length > 0 && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap ml-11">
                        {followUpSuggestions[message.id].map((q, i) => (
                          <button
                            key={i}
                            onClick={() => { setInputValue(q); inputRef.current?.focus(); }}
                            disabled={isSendingRef.current}
                            className="text-left rounded-2xl border border-border bg-background px-3.5 py-2 text-xs sm:text-sm leading-5 text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-foreground transition-all disabled:opacity-50 shadow-sm"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {/* Thinking animation */}
                {isTyping && (
                  <VaaniiLoadingAnimation
                    userName={userName}
                    userQuestion={currentQuestionRef.current}
                  />
                )}

                {/* Leave enough trailing room to place the newest question at the top. */}
                {activeMessageId && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none w-full shrink-0"
                    style={{ minHeight: "calc(100% - 5rem)" }}
                  />
                )}
              </div>

              {/* Input area */}
              <div
                className="flex-shrink-0 border-t border-border/60 px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] md:mx-6 md:mb-5 md:rounded-2xl md:border md:border-border/60 md:bg-background/55 md:px-5 md:pb-4"
              >
                <div className="flex md:gap-2">
                  <div className="flex-1 relative">
                    {voiceSupported ? (
                      <button
                        onClick={toggleVoiceInput}
                        className={`absolute left-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                          isListening
                            ? "bg-red-500 text-white animate-pulse"
                            : "text-muted-foreground hover:bg-background hover:text-foreground"
                        }`}
                        aria-label={isListening ? "Stop voice input" : "Voice input"}
                        aria-pressed={isListening}
                        title={isListening ? "Listening… tap to stop" : "Voice input"}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" y1="19" x2="12" y2="23" />
                          <line x1="8" y1="23" x2="16" y2="23" />
                        </svg>
                      </button>
                    ) : null}
                    <input
                      ref={inputRef}
                      type="text"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyPress={handleKeyPress}
                      placeholder={isListening ? "Listening…" : "Ask Vaanii anything..."}
                      className={`w-full rounded-full border border-border bg-background pr-12 py-3.5 text-base outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/10 transition-all md:px-6 md:py-2.5 md:text-sm ${voiceSupported ? "pl-11 md:pl-11" : "pl-5 md:pl-6"}`}
                    />
                    <button
                      onClick={handleSendMessage}
                      disabled={!inputValue.trim()}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all md:hidden"
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={handleSendMessage}
                    disabled={!inputValue.trim()}
                    className="hidden md:flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>

            </div>{/* end white card */}
          </div>{/* end chat area */}
        </div>
      </div>

      {/* Credit exhausted popup */}
      {showCreditPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={() => setShowCreditPopup(false)} />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-7 shadow-2xl">
            <div className="text-center">
              <h3 className="font-display text-xl text-foreground">Out of credits</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Hey {userName !== "User" ? userName : ""}, you have used all your credits, so please purchase credits to continue.
              </p>
            </div>
            <div className="mt-6">
              <PricingDialog
                className="w-full rounded-full bg-primary px-6 py-3.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 hover:opacity-90"
              >
                Purchase Credits
              </PricingDialog>
            </div>
            <button
              type="button"
              onClick={() => setShowCreditPopup(false)}
              className="mt-4 w-full py-2 text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Maybe later
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function SidebarTabs({
  view,
  onChange,
  savedCount,
}: {
  view: "chats" | "saved" | "history";
  onChange: (view: "chats" | "saved" | "history") => void;
  savedCount: number;
}) {
  const tabs = [
    { id: "chats" as const, label: "Chats" },
    { id: "saved" as const, label: savedCount ? `Saved (${savedCount})` : "Saved" },
    { id: "history" as const, label: "History" },
  ];
  return (
    <div className="mx-4 mt-3 flex rounded-full border border-border bg-background/60 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`flex-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
            view === tab.id
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function SavedList({
  bookmarks,
  copiedId,
  onCopy,
  onDelete,
  onReuse,
}: {
  bookmarks: Bookmark[];
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onReuse: (question: string) => void;
}) {
  if (bookmarks.length === 0) {
    return (
      <p className="px-3 text-xs text-muted-foreground">
        No saved readings yet. Tap the star on any answer to keep it here.
      </p>
    );
  }
  return (
    <>
      {bookmarks.map((bookmark) => (
        <BookmarkItem
          key={bookmark.id}
          bookmark={bookmark}
          copied={copiedId === bookmark.id}
          onCopy={() => onCopy(bookmark.id, bookmark.answer)}
          onDelete={() => onDelete(bookmark.id)}
          onReuse={() => onReuse(bookmark.question)}
        />
      ))}
    </>
  );
}

function BookmarkItem({
  bookmark,
  copied,
  onCopy,
  onDelete,
  onReuse,
}: {
  bookmark: Bookmark;
  copied: boolean;
  onCopy: () => void;
  onDelete: () => void;
  onReuse: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const dateLabel = new Date(bookmark.createdAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
  return (
    <div className="rounded-xl border border-border bg-background/50">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start gap-2 px-3 py-2.5 text-left"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="2"
          className="mt-0.5 shrink-0 text-primary"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {bookmark.question || "Saved reading"}
          </span>
          <span className="block text-[11px] text-muted-foreground">{dateLabel}</span>
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`mt-1 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {expanded && (
        <div className="border-t border-border/60 px-3 py-2.5">
          <p className="whitespace-pre-wrap text-xs leading-5 text-muted-foreground">
            {bookmark.answer}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <button
              onClick={onCopy}
              className="text-xs font-medium text-primary hover:underline"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
            <button
              onClick={onReuse}
              className="text-xs font-medium text-primary hover:underline"
            >
              Ask again
            </button>
            <button
              onClick={onDelete}
              className="ml-auto text-xs text-muted-foreground hover:text-red-500"
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function HistoryList({
  items,
  loaded,
  onReuse,
}: {
  items: HistoryItem[];
  loaded: boolean;
  onReuse: (question: string) => void;
}) {
  if (!loaded) {
    return <p className="px-3 text-xs text-muted-foreground">Loading history…</p>;
  }
  if (items.length === 0) {
    return (
      <p className="px-3 text-xs text-muted-foreground">
        No past questions yet. Every question you ask Vaanii shows up here.
      </p>
    );
  }
  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-xl border border-border bg-background/50 px-3 py-2.5"
        >
          <p className="text-sm font-medium text-foreground line-clamp-2">
            {item.question}
          </p>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
            {item.dateLabel && <span>{item.dateLabel}</span>}
            {item.creditsAfter !== null && (
              <span>· {item.creditsAfter} credits left</span>
            )}
            <button
              onClick={() => onReuse(item.question)}
              className="ml-auto font-medium text-primary hover:underline"
            >
              Ask again
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

function formatAssistantContent(content: string): string[] {
  const text = content.trim();
  if (!text) return [];

  const explicitLines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (explicitLines.length > 1) return explicitLines;

  const sentences = text
    .replace(/\s+/g, " ")
    .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
    ?.map((s) => s.trim())
    .filter(Boolean) || [text];

  const chunks: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) {
    chunks.push(sentences.slice(i, i + 2).join(" "));
  }
  return chunks;
}
