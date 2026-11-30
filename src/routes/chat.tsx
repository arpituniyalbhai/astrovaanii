import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { z } from "zod";
import { auth, onUserDoc } from "@/lib/firebase";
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
const FREE_CHAT_USED_KEY = "vaanii_free_chat_used";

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
  const isFirstAnswerRef = useRef(true);
  const currentQuestionRef = useRef(initialQuestion);
  const typingStartRef = useRef(0);
  const [isFreeUser, setIsFreeUser] = useState(false);
  const [hasUsedFreeChat, setHasUsedFreeChat] = useState(false);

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
      if (err.message === "NO_CREDITS") return;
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

  const handleSendMessage = () => {
    if (!inputValue.trim() || isSendingRef.current) return;
    if (questionsRemaining <= 0) {
      setShowCreditPopup(true);
      return;
    }
    isSendingRef.current = true;
    
    const convId = activeConversationId || Date.now().toString();
    if (!activeConversationId) {
      setActiveConversationId(convId);
    }
    
    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content: inputValue,
      timestamp: new Date(),
    };
    setActiveMessageId(userMessage.id);
    setMessages((prev) => [...prev, userMessage]);
    
    currentQuestionRef.current = inputValue;
    setInputValue("");
    
    const currentHistory = messages;

    const botIdRef = { current: null as string | null };

    setIsTyping(true);
    streamToVaanii(userMessage.content, currentHistory, convId, (full, reasoning) => {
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
      })
      .catch((err) => {
        console.error("Chat error:", err);
        setIsTyping(false);
        isSendingRef.current = false;
        const name = userNameRef.current;
        if (err.message === "NO_CREDITS") {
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
        console.log("Stream promise resolved (finally)");
        isSendingRef.current = false;
      });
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

            <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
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
            </nav>

            <div className="px-4 py-4 border-t border-border">
              <button
                onClick={() => {
                  navigate({ to: "/" });
                  setIsSidebarOpen(false);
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

            <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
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
            <button
              onClick={() => navigate({ to: "/dashboard" })}
              className="ml-auto text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back to Dashboard
            </button>
          </header>

          {/* Chat area */}
          <div className="flex-1 flex flex-col overflow-hidden min-h-0 md:p-5">
            
            {/* Desktop: white card container wrapping everything */}
            <div className="flex-1 flex flex-col overflow-hidden min-h-0 md:bg-card/80 md:rounded-2xl md:border md:border-border md:shadow-sm">
              
              {/* Credits remaining */}
              <div className="flex-shrink-0 px-4 pt-4 pb-2 flex justify-start md:px-8 md:pt-5">
                <div className={`rounded-full px-4 py-1.5 ${questionsRemaining <= 0 ? "bg-red-50 border border-red-200" : "bg-amber-50 border border-amber-200"}`}>
                  <span className={`text-sm font-medium ${questionsRemaining <= 0 ? "text-red-500" : "text-amber-600"}`}>
                    {questionsRemaining <= 0 ? "No credits left" : `${questionsRemaining} credit${questionsRemaining !== 1 ? 's' : ''} remaining`}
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
                {questionsRemaining <= 0 ? (
                  <div className="flex md:gap-2">
                    <div className="flex-1 relative">
                      <input
                        ref={inputRef}
                        type="text"
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask Vaanii anything..."
                        className="w-full rounded-full border border-border bg-background pl-5 pr-12 py-3.5 text-base outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/10 transition-all md:px-6 md:py-2.5 md:text-sm"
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
                ) : (
                  <div className="flex md:gap-2">
                    <div className="flex-1 relative">
                      <input
                        ref={inputRef}
                        type="text"
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask Vaanii anything..."
                        className="w-full rounded-full border border-border bg-background pl-5 pr-12 py-3.5 text-base outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/10 transition-all md:px-6 md:py-2.5 md:text-sm"
                      />
                      {/* Inside input on mobile */}
                      <button
                        onClick={handleSendMessage}
                        disabled={!inputValue.trim()}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all md:hidden"
                        aria-label="Send message"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </div>
                    {/* Separate button on desktop */}
                    <button
                      onClick={handleSendMessage}
                      disabled={!inputValue.trim()}
                      className="hidden md:flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                )}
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
