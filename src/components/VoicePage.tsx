import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, AudioLines, Check, Mic, MicOff, Phone, PhoneOff, Settings, ShieldCheck, Sparkles, Volume2, X } from "lucide-react";
import { experimental_useRealtime as useRealtime } from "@ai-sdk/react";
import { gateway } from "@ai-sdk/gateway";
import { PricingDialog } from "@/components/PricingDialog";
import { auth } from "@/lib/firebase";
import { buildAstrologyContext } from "@/lib/astrology-context-builder";
import vaaniiPersona from "@/assets/vaanii-persona.jpg";
import brandIcon from "@/assets/astrovaanii-logo.png";

interface TranscriptMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

type ConnectionState = "idle" | "connecting" | "connected" | "error" | "ended";

const VOICE_OPTIONS = [
  { id: "Kore", name: "Kore", gender: "female" as const },
  { id: "Aoede", name: "Aoede", gender: "female" as const },
  { id: "Achird", name: "Achird", gender: "male" as const },
  { id: "Charon", name: "Charon", gender: "male" as const },
];

export function VoicePage() {
  const navigate = useNavigate();
  
  // Session state
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [showCreditsDialog, setShowCreditsDialog] = useState(false);
  const [showPricingDialog, setShowPricingDialog] = useState(false);
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  
  // Settings
  const [selectedVoice, setSelectedVoice] = useState("Kore");
  const [showSettings, setShowSettings] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  
  // Transcript
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [liveUserText, setLiveUserText] = useState("");
  
  // Audio visualization data
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(20).fill(10));
  
  // Get user data
  const [userName, setUserName] = useState("User");
  
  const [userChart, setUserChart] = useState<any>();

  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    try {
      const local = JSON.parse(localStorage.getItem("userData") || "{}");
      setUserName(local.name || "User");
      setUserChart(local.chart);
      setUserEmail(local.email || auth.currentUser?.email || "");
    } catch {
      setUserEmail(auth.currentUser?.email || "");
    }
  }, []);

  const sessionStartTimeRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecognitionRef = useRef<{ stop: () => void } | null>(null);
  const lastSpeechResultIndexRef = useRef(-1);

  // Build astrology context function
  const buildSystemContext = useCallback((question: string = "") => {
    if (!userChart) return null;
    
    const { systemMessages } = buildAstrologyContext(
      userChart,
      question || "Hello, I'd like to discuss my life with you.",
      { name: userName },
      undefined,
      true, // isVoiceMode
    );
    
    return systemMessages.map((m) => m.content).join("\n\n");
  }, [userChart, userName]);

  // Realtime hook - configured with voice selection
  const realtimeApi = useMemo(() => ({
    token: userEmail ? `/api/voice/setup?email=${encodeURIComponent(userEmail)}` : "/api/voice/setup",
  }), [userEmail]);
  const realtimeSessionConfig = useMemo(() => ({
      instructions: buildSystemContext() || "You are Vaanii, a Vedic astrology assistant. Answer naturally and conversationally, matching the user's language.",
      voice: selectedVoice,
    }), [buildSystemContext, selectedVoice]);
  const realtimeModel = useMemo(
    () => gateway.experimental_realtime("google/gemini-3.8-live"),
    [],
  );
  const handleRealtimeError = useCallback((realtimeError: unknown) => {
    const message = realtimeError instanceof Error ? realtimeError.message : String(realtimeError);
    if (message.includes("402") || message.includes("NO_CREDITS")) {
      setShowCreditsDialog(true);
      setConnectionState("error");
      setError("Your starter or purchased voice credits are used up.");
      speechRecognitionRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      return;
    }
    setError(message || "The voice connection was interrupted.");
    setConnectionState("error");
  }, []);
  const realtime = useRealtime({
    model: realtimeModel,
    api: realtimeApi,
    sessionConfig: realtimeSessionConfig,
    onError: handleRealtimeError,
  });

  // End session and notify server
  const endSession = useCallback(async () => {
    realtime.close();
    speechRecognitionRef.current?.stop();
    speechRecognitionRef.current = null;
    setLiveUserText("");
    
    // Cleanup audio resources
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        await audioContextRef.current.close();
      } catch {
        // Ignore
      }
      audioContextRef.current = null;
    }
    
    if (sessionStartTimeRef.current) {
      const duration = Date.now() - sessionStartTimeRef.current;
      
      if (userEmail) {
        try {
          await fetch("/api/voice/end", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: userEmail, sessionDuration: duration }),
          });
        } catch (err) {
          console.error("Failed to notify server of session end:", err);
        }
      }
    }
    
    setSessionStartTime(null);
    sessionStartTimeRef.current = null;
    setConnectionState("idle");
    setSessionToken(null);
    setAudioLevels(new Array(20).fill(10));
  }, [realtime, userEmail]);
  const endSessionRef = useRef(endSession);
  useEffect(() => {
    endSessionRef.current = endSession;
  }, [endSession]);

  // Handle page visibility change
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && connectionState === "connected") {
        console.log("Page hidden, ending session");
        endSession();
      }
    };
    
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [connectionState, endSession]);

  // Start session - get token first
  const startSession = async () => {
    if (connectionState !== "idle") return;
    
    setConnectionState("connecting");
    setError(null);
    
    if (!userEmail) {
      setError("Please sign in to start a voice session");
      setConnectionState("error");
      return;
    }
    
    try {
      // Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 24000,
        },
      });
      
      mediaStreamRef.current = stream;

      // Mirror the working chat microphone's browser transcription so the
      // user's words are visible immediately, including interim recognition.
      const speechApi = window as Window & {
        SpeechRecognition?: new () => any;
        webkitSpeechRecognition?: new () => any;
      };
      const SpeechRecognition = speechApi.SpeechRecognition || speechApi.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.lang = navigator.language || "en-IN";
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event: any) => {
          let spoken = "";
          for (let i = 0; i < event.results.length; i += 1) {
            spoken += `${event.results[i][0].transcript} `;
            if (event.results[i].isFinal && i > lastSpeechResultIndexRef.current) {
              const finalText = String(event.results[i][0].transcript || "").trim();
              if (finalText) realtime.sendTextMessage(finalText);
              lastSpeechResultIndexRef.current = i;
            }
          }
          setLiveUserText(spoken.trim());
        };
        recognition.onerror = (event: any) => {
          console.warn("Browser speech transcription unavailable:", event.error);
        };
        speechRecognitionRef.current = recognition;
        try {
          recognition.start();
        } catch (recognitionError) {
          console.warn("Could not start browser speech transcription:", recognitionError);
        }
      }
      
      // Set up audio visualization
      const audioContext = new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      
      // The SDK calls the setup route once to mint a short-lived token. The route
      // reads AI_GATEWAY_API_KEY from Vercel's server runtime environment.
      // Browser speech recognition transcribes the microphone and sends the
      // final utterance to the model as text, avoiding duplicate audio input.
      await realtime.connect({ stream, capture: false });
      setSessionStartTime(Date.now());
      sessionStartTimeRef.current = Date.now();
      setConnectionState("connected");
      
    } catch (err) {
      console.error("Failed to start session:", err);
      if (err instanceof Error) {
        if (err.name === "NotAllowedError") {
          setError("Microphone access denied. Please allow microphone access to use voice features.");
        } else if (err.name === "NotFoundError") {
          setError("No microphone found. Please connect a microphone and try again.");
        } else {
          setError(err.message || "Failed to start session");
        }
      } else {
        setError("Failed to start session");
      }
      setConnectionState("error");
      speechRecognitionRef.current?.stop();
      speechRecognitionRef.current = null;
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      if (audioContextRef.current) {
        await audioContextRef.current.close().catch(() => undefined);
        audioContextRef.current = null;
      }
    }
  };

  // Update audio visualization
  useEffect(() => {
    let animationFrameId: number;
    
    const updateVisualization = () => {
      if (analyserRef.current && (realtime.isCapturing || realtime.isPlaying)) {
        const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
        analyserRef.current.getByteFrequencyData(dataArray);
        
        // Convert to 20 bars
        const newLevels = new Array(20).fill(10);
        const step = Math.floor(dataArray.length / 20);
        
        for (let i = 0; i < 20; i++) {
          const value = dataArray[i * step];
          newLevels[i] = Math.max(10, (value / 255) * 50);
        }
        
        setAudioLevels((current) =>
          current.every((level, index) => Math.abs(level - newLevels[index]) < 2)
            ? current
            : newLevels,
        );
      } else {
        setAudioLevels((current) =>
          current.every((level) => level === 10) ? current : new Array(20).fill(10),
        );
      }
      
      animationFrameId = requestAnimationFrame(updateVisualization);
    };
    
    if (connectionState === "connected") {
      updateVisualization();
    }
    
    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [connectionState, realtime.isCapturing, realtime.isPlaying]);

  // Handle transcript updates from realtime
  useEffect(() => {
    const nextTranscript = realtime.messages.flatMap((msg: any) => {
      const parts = Array.isArray(msg.parts) ? msg.parts : [];
      const content = parts
        .filter((part: any) => part.type === "text" && typeof part.text === "string")
        .map((part: any) => part.text)
        .join("") || (typeof msg.content === "string" ? msg.content : "");
      if (!content.trim() || (msg.role !== "user" && msg.role !== "assistant")) return [];
      return [{ role: msg.role, content: content.trim(), timestamp: new Date() } as TranscriptMessage];
    });
    setTranscript((current) => {
      const unchanged = current.length === nextTranscript.length && current.every(
        (message, index) =>
          message.role === nextTranscript[index].role &&
          message.content === nextTranscript[index].content,
      );
      return unchanged ? current : nextTranscript;
    });
  }, [realtime.messages]);

  // Bill from server time every five seconds; stop the model as soon as the
  // balance is exhausted. The end endpoint settles the final partial interval.
  useEffect(() => {
    if (connectionState !== "connected" || !userEmail) return;
    let stopped = false;
    let timeoutId: number;
    const chargeCredits = async () => {
      try {
        const response = await fetch(`/api/voice/charge?email=${encodeURIComponent(userEmail)}`, {
          method: "POST",
        });
        if (response.status === 402) {
          if (stopped) return;
          stopped = true;
          setShowCreditsDialog(true);
          setError("Your voice credits are used up. Purchase more credits to continue.");
          await endSessionRef.current();
          setConnectionState("error");
          return;
        }
      } catch (chargeError) {
        console.error("Unable to check voice credit balance:", chargeError);
      }
      if (!stopped) timeoutId = window.setTimeout(chargeCredits, 60_000);
    };
    // First reconciliation is at 50 seconds; subsequent checks happen once a minute.
    timeoutId = window.setTimeout(chargeCredits, 50_000);
    return () => {
      stopped = true;
      window.clearTimeout(timeoutId);
    };
  }, [connectionState, userEmail]);

  // Connection status mapping
  const getConnectionState = (): ConnectionState => {
    if (error) return "error";
    if (connectionState === "connecting") return "connecting";
    if (connectionState === "connected") {
      if (realtime.status === "ready") return "connected";
      if (realtime.status === "connecting") return "connecting";
      if (realtime.status === "error") return "error";
    }
    if (connectionState === "ended") return "ended";
    return connectionState;
  };

  const currentConnectionState = getConnectionState();

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#100f0e] text-white selection:bg-amber-200/30">
      {/* Background orbs */}
      <div className="pointer-events-none absolute -left-40 -top-48 h-[560px] w-[560px] rounded-full bg-amber-400/10 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-52 -right-32 h-[520px] w-[520px] rounded-full bg-orange-700/10 blur-[120px]" />
      
      {/* Header */}
      <header className="relative z-20 flex h-[72px] items-center justify-between border-b border-white/[0.07] bg-black/20 px-5 md:px-10">
        <button
          onClick={() => {
            if (currentConnectionState === "connected") {
              endSession().then(() => navigate({ to: "/dashboard" }));
            } else {
              navigate({ to: "/dashboard" });
            }
          }}
          className="flex items-center gap-3 text-white/65 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <img src={brandIcon} alt="" width={26} height={26} className="h-[26px] w-[26px]" />
          <span className="font-display text-base text-white">Astro<span className="text-amber-300">Vaanii</span></span>
          <span className="hidden h-5 w-px bg-white/10 sm:block" />
          <span className="hidden text-sm text-white/45 sm:block">Voice session</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTranscript(!showTranscript)}
            className={`rounded-xl border px-3 py-2 text-sm transition-colors ${showTranscript ? "border-white/15 bg-white/[0.07] text-white" : "border-transparent text-white/55 hover:bg-white/[0.06]"}`}
            title="Toggle transcript"
          >
            <span className="flex items-center gap-2"><AudioLines className="h-4 w-4" /><span className="hidden sm:inline">Transcript</span></span>
          </button>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="rounded-xl border border-white/10 p-2.5 text-white/60 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>
      
      {/* Main content */}
      <main className="relative z-10 mx-auto grid min-h-[calc(100dvh-72px)] max-w-[1440px] grid-cols-1 gap-8 px-5 py-7 md:px-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12 lg:py-10">
        <section className="flex min-h-[640px] flex-col items-center justify-center rounded-[32px] border border-white/[0.07] bg-white/[0.025] px-6 py-12 text-center shadow-2xl shadow-black/20 backdrop-blur-sm">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-amber-200/15 bg-amber-100/[0.06] px-3.5 py-2 text-xs font-medium tracking-wide text-amber-100/80">
            <span className={`h-1.5 w-1.5 rounded-full ${currentConnectionState === "connected" ? "animate-pulse bg-emerald-400" : "bg-amber-200/70"}`} />
            {currentConnectionState === "connected" ? "SESSION LIVE" : currentConnectionState === "connecting" ? "CONNECTING SECURELY" : "PRIVATE VOICE SESSION"}
          </div>
        
        {/* Connection idle state */}
        {currentConnectionState === "idle" && (
          <div className="text-center">
            <div className="relative mx-auto mb-8 h-36 w-36">
              <div className="absolute -inset-5 rounded-full bg-amber-300/[0.07] blur-2xl" />
              <img
                src={vaaniiPersona}
                alt="Vaanii"
                className="relative h-full w-full rounded-full border border-amber-100/30 object-cover p-1.5 shadow-[0_0_60px_rgba(217,164,87,0.16)]"
              />
              <div className="absolute inset-0 rounded-full border-2 border-primary/30 animate-pulse" />
            </div>
            <h1 className="mb-3 font-display text-4xl tracking-tight text-white md:text-5xl">
              Speak with Vaanii
            </h1>
            <p className="mb-9 max-w-lg text-base leading-7 text-white/50">
              Have a real-time conversation with your AI astrologer. Ask about your career, relationships, or any life question.
            </p>
            <button
              onClick={startSession}
              className="group mx-auto flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-br from-amber-200 to-amber-400 px-7 py-4 font-semibold text-stone-950 shadow-[0_10px_40px_rgba(217,164,87,0.2)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_48px_rgba(217,164,87,0.3)] disabled:opacity-60"
            >
              <Mic className="h-5 w-5" />
              Start Conversation
            </button>
          </div>
        )}
        
        {/* Connecting state */}
        {currentConnectionState === "connecting" && (
          <div className="w-full max-w-md text-center">
            <div className="relative mx-auto mb-9 grid h-40 w-40 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full border border-amber-200/20 [animation-duration:2.8s]" />
              <span className="absolute inset-3 animate-[spin_8s_linear_infinite] rounded-full border border-dashed border-amber-100/25" />
              <span className="absolute inset-6 animate-pulse rounded-full bg-amber-200/[0.08] blur-xl" />
              <img src={vaaniiPersona} alt="Vaanii" className="relative h-24 w-24 rounded-full border border-amber-100/40 object-cover p-1 shadow-[0_0_45px_rgba(217,164,87,0.2)]" />
              <span className="absolute right-5 top-7 h-2 w-2 animate-pulse rounded-full bg-amber-100" />
              <span className="absolute bottom-6 left-5 h-1.5 w-1.5 animate-pulse rounded-full bg-orange-200 [animation-delay:500ms]" />
            </div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-100/65">Preparing your private session</p>
            <h2 className="font-display text-3xl tracking-tight text-white">Connecting to Vaanii</h2>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-white/45">We’re checking your voice credits, opening a secure audio session, and getting your microphone ready.</p>
            <div className="mx-auto mt-8 flex max-w-xs items-center justify-center gap-2">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((bar) => <span key={bar} className="h-5 w-1 origin-center animate-pulse rounded-full bg-gradient-to-t from-amber-500/35 to-amber-100/80" style={{ animationDelay: `${bar * 90}ms`, animationDuration: "900ms" }} />)}
            </div>
            <div className="mx-auto mt-8 h-1 w-48 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full w-1/3 animate-[voice-progress_1.6s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-amber-300/40 via-amber-100 to-amber-300/40" /></div>
            <style>{"@keyframes voice-progress { 0% { transform: translateX(-120%); } 100% { transform: translateX(420%); } }"}</style>
          </div>
        )}
        
        {/* Connected state */}
        {currentConnectionState === "connected" && (
          <div className="w-full max-w-lg text-center">
            {/* Vaanii avatar */}
            <div className="relative w-24 h-24 mx-auto mb-8">
              <img
                src={vaaniiPersona}
                alt="Vaanii"
                className={`w-full h-full rounded-full object-cover border-4 transition-all ${
                  realtime.isPlaying ? "border-amber-200/70 scale-105 shadow-[0_0_40px_rgba(217,164,87,0.2)]" : "border-white/20"
                }`}
              />
              {realtime.isPlaying && (
                <div className="absolute inset-0 rounded-full bg-primary/20 animate-pulse" />
              )}
            </div>
            
            {/* Status indicator */}
            <div className="mb-8">
              {realtime.isCapturing && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary">
                  <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  <span className="text-sm font-medium">Listening...</span>
                </div>
              )}
              {realtime.isPlaying && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary">
                  <Volume2 className="h-4 w-4" />
                  <span className="text-sm font-medium">Speaking...</span>
                </div>
              )}
            </div>
            
            {/* Audio visualizer with real data */}
            <div className="h-16 mb-8 flex items-center justify-center gap-1">
              {audioLevels.map((level, i) => (
                <div
                  key={i}
                  className={`w-1 rounded-full transition-all ${
                    realtime.isCapturing || realtime.isPlaying
                      ? "bg-primary"
                      : "bg-border"
                  }`}
                  style={{
                    height: `${level}px`,
                    transitionDuration: "50ms",
                  }}
                />
              ))}
            </div>
            
            {/* Controls */}
            <div className="flex items-center justify-center gap-4">
              {realtime.isPlaying && (
                <button
                  onClick={() => realtime.cancelResponse()}
                  className="p-4 rounded-full bg-background border border-border hover:border-primary/50 transition-colors text-muted-foreground hover:text-foreground"
                  title="Interrupt"
                >
                  <MicOff className="h-6 w-6" />
                </button>
              )}
              
              <button
                onClick={endSession}
                className="p-4 rounded-full bg-destructive text-destructive-foreground hover:opacity-90 transition-opacity shadow-lg"
                title="End call"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
            </div>
            
            {/* Session duration */}
            {sessionStartTime && (
              <p className="mt-6 text-xs text-muted-foreground">
                Session duration: {Math.floor((Date.now() - sessionStartTime) / 1000)}s
              </p>
            )}
          </div>
        )}
        
        {/* Error state */}
        {currentConnectionState === "error" && (
          <div className="text-center max-w-md">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-destructive/10 flex items-center justify-center">
              <X className="h-8 w-8 text-destructive" />
            </div>
            <h2 className="font-display text-2xl text-foreground mb-2">Connection Failed</h2>
            <p className="text-muted-foreground mb-6">{error || "Something went wrong"}</p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={startSession}
                className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-medium hover:opacity-90 transition-opacity"
              >
                Try Again
              </button>
              <button
                onClick={() => navigate({ to: "/dashboard" })}
                className="px-6 py-3 rounded-full border border-border hover:bg-background/80 transition-colors"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        )}
        
        {/* Ended state */}
        {currentConnectionState === "ended" && (
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
              <Phone className="h-8 w-8 text-primary" />
            </div>
            <h2 className="font-display text-2xl text-foreground mb-2">Session Ended</h2>
            <p className="text-muted-foreground mb-6">Your voice session has ended</p>
            <button
              onClick={() => navigate({ to: "/dashboard" })}
              className="px-6 py-3 rounded-full bg-primary text-primary-foreground font-medium hover:opacity-90 transition-opacity"
            >
              Back to Dashboard
            </button>
          </div>
        )}
        </section>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-8 lg:h-fit">
          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-white/85"><Sparkles className="h-4 w-4 text-amber-200" /> Your session</div>
            <div className="space-y-4">
              <div className="flex items-start gap-3"><div className="mt-0.5 rounded-lg bg-white/[0.06] p-2"><Mic className="h-4 w-4 text-white/65" /></div><div><p className="text-sm text-white/85">Speak naturally</p><p className="mt-1 text-xs leading-5 text-white/40">Ask about relationships, career, timing, or your chart.</p></div></div>
              <div className="flex items-start gap-3"><div className="mt-0.5 rounded-lg bg-white/[0.06] p-2"><ShieldCheck className="h-4 w-4 text-white/65" /></div><div><p className="text-sm text-white/85">Private by design</p><p className="mt-1 text-xs leading-5 text-white/40">Your microphone is used only while the session is active.</p></div></div>
              <div className="flex items-start gap-3"><div className="mt-0.5 rounded-lg bg-white/[0.06] p-2"><Volume2 className="h-4 w-4 text-white/65" /></div><div><p className="text-sm text-white/85">Voice: {VOICE_OPTIONS.find((voice) => voice.id === selectedVoice)?.name}</p><button onClick={() => setShowSettings(true)} className="mt-1 text-xs text-amber-200/80 hover:text-amber-100">Change voice settings</button></div></div>
            </div>
          </div>
          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium text-white/85">Conversation</h2>{(transcript.length > 0 || liveUserText) && <button onClick={() => { setTranscript([]); setLiveUserText(""); }} className="text-xs text-white/40 hover:text-white/80">Clear</button>}</div>
            {transcript.length > 0 || liveUserText ? <div className="max-h-[360px] space-y-4 overflow-y-auto pr-1">{transcript.map((msg, i) => <div key={i} className="border-l border-white/10 pl-3"><p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-100/65">{msg.role === "assistant" ? "Vaanii" : "You"}</p><p className="text-sm leading-6 text-white/65">{msg.content}</p></div>)}{liveUserText && <div className="border-l border-amber-200/50 pl-3"><p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-100/65">You · live</p><p aria-live="polite" className="text-sm leading-6 text-white/85">{liveUserText}</p></div>}</div> : <div className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center"><AudioLines className="mx-auto mb-2 h-5 w-5 text-white/25"/><p className="text-xs leading-5 text-white/40">Your conversation will appear here as you speak.</p></div>}
          </div>
          <p className="px-2 text-[11px] leading-5 text-white/30">Astrology guidance is for reflection and personal insight.</p>
        </aside>
      </main>
      
      {/* Settings panel */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setShowSettings(false)} />
          <div className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display text-lg">Voice Settings</h3>
              <button
                onClick={() => setShowSettings(false)}
                className="p-1 rounded-full hover:bg-background/80 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-2">Voice</label>
                <div className="grid grid-cols-2 gap-2">
                  {VOICE_OPTIONS.map((voice) => (
                    <button
                      key={voice.id}
                      onClick={() => setSelectedVoice(voice.id)}
                      className={`p-3 rounded-xl border text-sm transition-colors ${
                        selectedVoice === voice.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/50"
                      }`}
                    >
                      <div className="font-medium">{voice.name}</div>
                      <div className="text-xs text-muted-foreground capitalize">{voice.gender}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Transcript panel */}
      {showTranscript && transcript.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-40 max-w-2xl mx-auto">
          <div className="bg-card/90 backdrop-blur-md border border-border rounded-2xl p-4 shadow-xl max-h-48 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-medium text-foreground">Conversation</h4>
              <button
                onClick={() => setTranscript([])}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </div>
            <div className="space-y-2">
              {transcript.map((msg, i) => (
                <div
                  key={i}
                  className={`text-sm ${
                    msg.role === "user" ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <span className="font-medium capitalize">{msg.role}:</span> {msg.content}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {showCreditsDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="voice-credits-title">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#191715] p-7 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-200/10 text-amber-200"><AudioLines className="h-5 w-5" /></div>
            <h2 id="voice-credits-title" className="font-display text-2xl text-white">Voice credits used</h2>
            <p className="mt-2 text-sm leading-6 text-white/55">You’ve used your available credits. Purchase extra credits to continue your conversation.</p>
            <button
              type="button"
              onClick={() => {
                setShowCreditsDialog(false);
                setShowPricingDialog(true);
              }}
              className="mt-6 w-full rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-5 py-3 font-semibold text-stone-950 hover:brightness-105"
            >
              Purchase extra credits
            </button>
            <button onClick={() => { setShowCreditsDialog(false); navigate({ to: "/dashboard" }); }} className="mt-3 w-full rounded-xl border border-white/10 px-5 py-3 text-sm text-white/65 hover:bg-white/5">Maybe later</button>
          </div>
        </div>
      )}
      <PricingDialog open={showPricingDialog} onOpenChange={setShowPricingDialog} hideTrigger />
    </div>
  );
}
