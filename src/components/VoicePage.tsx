import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, AudioLines, Check, Mic, MicOff, Phone, PhoneOff, Settings, ShieldCheck, Sparkles, Volume2, X } from "lucide-react";
import { experimental_useRealtime as useRealtime } from "@ai-sdk/react";
import { gateway } from "@ai-sdk/gateway";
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
  const [sessionStartTime, setSessionStartTime] = useState<number | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  
  // Settings
  const [selectedVoice, setSelectedVoice] = useState("Kore");
  const [showSettings, setShowSettings] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  
  // Transcript
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  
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
  const realtime = useRealtime({
    model: gateway.experimental_realtime("google/gemini-3.8-live"),
    api: { token: "/api/voice/setup" },
    sessionConfig: {
      instructions: buildSystemContext() || "You are Vaanii, a Vedic astrology assistant. Answer naturally and conversationally, matching the user's language.",
      voice: selectedVoice,
    },
  });

  // End session and notify server
  const endSession = useCallback(async () => {
    realtime.close();
    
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
      
      // Set up audio visualization
      const audioContext = new AudioContext({ sampleRate: 24000 });
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      
      const setupRes = await fetch("/api/voice/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: userEmail, isFree: false }),
      });
      
      const setupData = await setupRes.json();
      
      if (!setupRes.ok) {
        if (setupData.error === "NO_CREDITS") {
          setError("You've run out of credits. Please purchase more to continue.");
        } else if (setupData.error === "MAX_CONCURRENT_SESSIONS") {
          setError("You already have an active voice session.");
        } else {
          setError(setupData.message || "Failed to start session");
        }
        setConnectionState("error");
        // Release microphone and audio resources when setup fails.
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        await audioContext.close().catch(() => undefined);
        audioContextRef.current = null;
        return;
      }
      
      setSessionToken(setupData.token);
      // Keep the microphone stream attached when the SDK fetches its short-lived
      // token from the setup endpoint.
      await realtime.connect({ stream, capture: true });
      setConnectionState("connected");
      setSessionStartTime(Date.now());
      sessionStartTimeRef.current = Date.now();
      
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
        
        setAudioLevels(newLevels);
      } else {
        setAudioLevels(new Array(20).fill(10));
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
    if (realtime.messages && realtime.messages.length > 0) {
      setTranscript(
        realtime.messages.map((msg: any) => ({
          role: msg.role,
          content: msg.content,
          timestamp: new Date(),
        }))
      );
    }
  }, [realtime.messages]);

  // Connection status mapping
  const getConnectionState = (): ConnectionState => {
    if (error) return "error";
    if (connectionState === "connecting") return "connecting";
    if (connectionState === "connected") {
      if (realtime.status === "ready") return "connected";
      if (realtime.status === "connecting") return "connecting";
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
              className="group flex items-center gap-3 rounded-2xl bg-gradient-to-br from-amber-200 to-amber-400 px-7 py-4 font-semibold text-stone-950 shadow-[0_10px_40px_rgba(217,164,87,0.2)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_48px_rgba(217,164,87,0.3)] disabled:opacity-60"
            >
              <Mic className="h-5 w-5" />
              Start Conversation
            </button>
          </div>
        )}
        
        {/* Connecting state */}
        {currentConnectionState === "connecting" && (
          <div className="text-center">
            <div className="w-20 h-20 mx-auto mb-6 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
            <h2 className="font-display text-2xl text-foreground mb-2">Connecting...</h2>
            <p className="text-muted-foreground">Setting up your voice session</p>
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
                  realtime.isSpeaking ? "border-primary/50 scale-105" : "border-primary/20"
                }`}
              />
              {realtime.isSpeaking && (
                <div className="absolute inset-0 rounded-full bg-primary/20 animate-pulse" />
              )}
            </div>
            
            {/* Status indicator */}
            <div className="mb-8">
              {realtime.isListening && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary">
                  <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  <span className="text-sm font-medium">Listening...</span>
                </div>
              )}
              {realtime.isSpeaking && (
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
                    realtime.isListening || realtime.isSpeaking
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
              {realtime.isSpeaking && (
                <button
                  onClick={() => realtime.interrupt()}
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
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium text-white/85">Conversation</h2>{transcript.length > 0 && <button onClick={() => setTranscript([])} className="text-xs text-white/40 hover:text-white/80">Clear</button>}</div>
            {transcript.length > 0 ? <div className="max-h-[360px] space-y-4 overflow-y-auto pr-1">{transcript.map((msg, i) => <div key={i} className="border-l border-white/10 pl-3"><p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-100/65">{msg.role === "assistant" ? "Vaanii" : "You"}</p><p className="text-sm leading-6 text-white/65">{msg.content}</p></div>)}</div> : <div className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center"><AudioLines className="mx-auto mb-2 h-5 w-5 text-white/25"/><p className="text-xs leading-5 text-white/40">Your conversation will appear here as you speak.</p></div>}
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
    </div>
  );
}
