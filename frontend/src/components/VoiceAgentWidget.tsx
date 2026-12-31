import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ExternalLink,
  Globe,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { phase4Api } from "../api/phase4";
import { useToast } from "../hooks/useToast";
import type { VoiceTurn } from "../types/phase4";

interface ChatMessage extends VoiceTurn {
  id: string;
  actionLabel?: string | null;
  actionRoute?: string | null;
  externalUrl?: string | null;
  externalLabel?: string | null;
  joinCode?: string | null;
  langBadge?: string | null;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

const LANGUAGES = [
  { code: "auto", label: "Auto Detect" },
  { code: "en-IN", label: "English (IN)" },
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "ml-IN", label: "മലയാളം (Malayalam)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
];

const SUGGESTIONS = [
  "Plan a 2-day Bengaluru trip for 40 students",
  "Send email to Infosys for IV",
  "Book hotel in Pune for 35 students",
  "Contact Infosys on WhatsApp",
  "Mark Infosys as accepted",
];

const FEMALE_VOICE_PRIORITY = [
  "microsoft neerja online",
  "microsoft neerja",
  "microsoft aria online",
  "microsoft jenny online",
  "microsoft zira",
  "microsoft heera",
  "google uk english female",
  "samantha",
  "veena",
  "lekha",
  "raveena",
  "karen",
  "moira",
  "tessa",
  "victoria",
];

const FEMALE_REGEX =
  /female|woman|zira|aria|jenny|neerja|heera|swara|sapna|pallavi|shruti|sobhana|aarohi|tanishaa|dhwani|samantha|victoria|karen|veena|lekha/i;

function pickFemaleVoice(
  voices: SpeechSynthesisVoice[],
  langCode: string
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const target = (langCode === "auto" ? "en-IN" : langCode).toLowerCase();
  const baseLang = target.split("-")[0];

  // 1. Female voice matching exact requested regional language
  const exactFemale = voices.find(
    (v) => v.lang.toLowerCase() === target && FEMALE_REGEX.test(v.name)
  );
  if (exactFemale) return exactFemale;

  // 2. Any voice matching exact regional language (for non-English scripts)
  if (baseLang !== "en") {
    const exactLang = voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
    if (exactLang) return exactLang;
  }

  // 3. Preferred natural English female voice (Indian English first)
  for (const preferred of FEMALE_VOICE_PRIORITY) {
    const found = voices.find((v) => v.name.toLowerCase().includes(preferred));
    if (found) return found;
  }

  const anyEnFemale = voices.find(
    (v) => v.lang.toLowerCase().startsWith("en") && FEMALE_REGEX.test(v.name)
  );
  return anyEnFemale || voices.find((v) => v.lang.toLowerCase().startsWith("en")) || voices[0];
}

export function VoiceAgentWidget() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState("auto");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm IV Buddy. Speak in English, Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, or Gujarati — I can plan your whole trip, email companies, book hotels, launch calls or WhatsApp, and update your IV Decision List.",
    },
  ]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const warm = () => window.speechSynthesis.getVoices();
    warm();
    window.speechSynthesis.onvoiceschanged = warm;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
    };
  }, []);

  const speak = (text: string, langCode: string) => {
    if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const chosen = pickFemaleVoice(window.speechSynthesis.getVoices(), langCode);
    if (chosen) {
      utter.voice = chosen;
      utter.lang = chosen.lang;
    } else {
      utter.lang = langCode === "auto" ? "en-IN" : langCode;
    }
    utter.rate = 0.98;
    utter.pitch = 1.08;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const sendToAgent = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned || busy) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: cleaned,
    };
    const history: VoiceTurn[] = [...messages, userMsg].slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setBusy(true);

    try {
      const res = await phase4Api.chatVoiceAgent(cleaned, history, language);
      const data = res.data;
      const detectedLang = data.detected_language || language;
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.reply_text,
        actionLabel: data.action_label,
        actionRoute: data.action_route,
        externalUrl: data.external_url,
        externalLabel: data.external_label,
        joinCode: data.created_join_code,
        langBadge: detectedLang !== "en-IN" ? detectedLang : null,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      speak(data.reply_text, detectedLang);

      if (data.action === "navigate" && data.action_route) {
        navigate(data.action_route);
      } else if (data.action === "generate_itinerary") {
        showToast("Itinerary planned and saved!", "success");
      } else if (data.action === "send_company_email") {
        showToast("IV email sent & added to Decision List!", "success");
      } else if (data.action === "book_hotel") {
        showToast("Hotel booking request created!", "success");
      } else if (data.action === "update_decision") {
        showToast("Company decision updated!", "success");
      } else if (data.action === "create_trip") {
        showToast(`Trip created! Join code: ${data.created_join_code}`, "success");
      }
    } catch {
      const fallback = "Sorry, I had trouble reaching the server. Please try again.";
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: "assistant", content: fallback },
      ]);
      showToast(fallback, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast(
        "Voice recognition isn't supported in this browser. Type below (Chrome/Edge recommended for mic).",
        "info"
      );
      return;
    }

    window.speechSynthesis?.cancel();
    const rec = new SpeechRec();
    rec.lang = language === "auto" ? "en-IN" : language;
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      setListening(false);
      if (transcript.trim()) {
        void sendToAgent(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      showToast("Microphone unavailable. Check permissions or type below.", "info");
    };
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendToAgent(inputText);
  };

  return (
    <div className="print:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close Voice Agent" : "Activate CampusIV Voice Agent"}
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full bg-navy px-4 py-3.5 text-sm font-semibold text-white shadow-card transition-transform hover:scale-[1.03] active:scale-[0.98] sm:bottom-6 sm:right-6"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-blue to-brand-teal">
          {(listening || speaking) && (
            <span className="absolute inset-0 animate-ping rounded-full bg-brand-teal opacity-60" />
          )}
          <Mic className="relative h-3.5 w-3.5 text-white" aria-hidden="true" />
        </span>
        <span className="hidden sm:inline">{open ? "Close Assistant" : "Voice Agent"}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-label="CampusIV Voice Agent"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="fixed bottom-20 right-4 z-50 flex h-[560px] max-h-[80vh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-card sm:right-6"
          >
            {/* Header with Language Picker */}
            <header className="space-y-2.5 bg-navy px-4 py-3 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-blue to-brand-teal">
                    <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold leading-tight">IV Buddy Voice</p>
                    <p className="text-[11px] text-teal-200">
                      {listening
                        ? "Listening..."
                        : busy
                        ? "Taking action..."
                        : speaking
                        ? "Speaking..."
                        : "Female voice · Multilingual AI"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      window.speechSynthesis?.cancel();
                      setMuted((m) => !m);
                    }}
                    aria-label={muted ? "Unmute voice replies" : "Mute voice replies"}
                    className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.speechSynthesis?.cancel();
                      setOpen(false);
                    }}
                    aria-label="Close voice drawer"
                    className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 shrink-0 text-teal-200" aria-hidden="true" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  aria-label="Select voice language"
                  className="w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-white focus:border-brand-teal focus:outline-none"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="text-navy">
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </header>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-surface p-3.5">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={[
                      "max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                      m.role === "user"
                        ? "bg-brand-blue text-white"
                        : "border border-slate-200 bg-white text-navy shadow-sm",
                    ].join(" ")}
                  >
                    {m.langBadge && (
                      <span className="mb-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                        {m.langBadge}
                      </span>
                    )}
                    <p>{m.content}</p>
                    {m.joinCode && (
                      <p className="mt-2 rounded-lg bg-brand-teal-soft px-2.5 py-1 font-mono text-[11px] font-bold text-teal-900">
                        Join Code: {m.joinCode}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
                      {m.externalUrl && m.externalLabel && (
                        <a
                          href={m.externalUrl}
                          target={m.externalUrl.startsWith("tel:") ? undefined : "_blank"}
                          rel={m.externalUrl.startsWith("tel:") ? undefined : "noopener noreferrer"}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-teal px-2.5 py-1 text-[11px] font-bold text-navy hover:opacity-90"
                        >
                          <span>{m.externalLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {m.actionRoute && m.actionLabel && (
                        <button
                          type="button"
                          onClick={() => navigate(m.actionRoute!)}
                          className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
                        >
                          <span>{m.actionLabel}</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {busy && (
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 w-fit">
                  Thinking...
                </div>
              )}

              {messages.length === 1 && !busy && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Try saying (any Indian language)
                  </p>
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void sendToAgent(s)}
                      className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left text-[11px] font-medium text-navy transition-colors hover:border-brand-blue hover:text-brand-blue"
                    >
                      &ldquo;{s}&rdquo;
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleFormSubmit}
              className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
            >
              <button
                type="button"
                onClick={toggleListening}
                aria-label={listening ? "Stop listening" : "Start voice input"}
                className={[
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors",
                  listening
                    ? "animate-pulse bg-rose-500 text-white"
                    : "bg-brand-teal-soft text-teal-800 hover:bg-teal-200",
                ].join(" ")}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  listening
                    ? "Listening..."
                    : language === "auto"
                    ? "Speak or type in any language..."
                    : `Speak/type in ${LANGUAGES.find((l) => l.code === language)?.label}...`
                }
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy placeholder:text-slate-400 focus:border-brand-blue focus:bg-white"
              />
              <button
                type="submit"
                disabled={busy || !inputText.trim()}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-blue text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
