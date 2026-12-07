import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  Languages,
  MapPin,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { AssistantResponse, ReportItem } from '../types';
import { ReportCard } from './ReportCard';

interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAction: (action: 'report_lost' | 'report_found' | 'explore_map') => void;
  onFocusOnMap: (buildingId: number) => void;
  onNavigate: (buildingId: number) => void;
  onClaim: (report: ReportItem) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

const SAMPLE_PROMPTS = [
  { lang: 'en', label: 'English', text: 'I lost my black wallet near the library.' },
  { lang: 'hi', label: 'हिन्दी', text: 'मेरा वॉलेट खो गया है।' },
  { lang: 'kn', label: 'ಕನ್ನಡ', text: 'ನನ್ನ ಐಡಿ ಕಾರ್ಡ್ ಕಳೆದುಹೋಗಿದೆ.' },
];

export const VoiceAssistantModal: React.FC<VoiceAssistantModalProps> = ({
  isOpen,
  onClose,
  onAction,
  onFocusOnMap,
  onNavigate,
  onClaim,
}) => {
  const [language, setLanguage] = useState<'auto' | 'en' | 'hi' | 'kn'>('auto');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  if (!isOpen) return null;

  const speakText = (text: string, lang: 'en' | 'hi' | 'kn') => {
    if (!speakReplies || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'kn' ? 'kn-IN' : 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on unsupported voices
    }
  };

  const sendQuery = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean) return;
    setLoading(true);
    setSpeechError(null);
    try {
      const res = await apiRequest<AssistantResponse>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: clean, language }),
      });
      setResponse(res);
      speakText(res.reply, res.detected_language);
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInput = () => {
    setSpeechError(null);
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setSpeechError('Voice recognition is not supported in this browser. Please type your request below.');
      return;
    }

    try {
      const rec = new Rec();
      rec.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput(transcript);
          sendQuery(transcript);
        }
      };
      rec.onerror = (ev) => {
        setListening(false);
        setSpeechError(
          ev.error === 'not-allowed'
            ? 'Microphone permission was denied. You can continue using text input.'
            : 'Could not capture voice clearly. Please type or try again.'
        );
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setSpeechError('Unable to start microphone input. Please type your message.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Ask CampusTrack AI Assistant"
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-slate-900 text-base">
                Ask CampusTrack AI
              </h2>
              <p className="text-xs text-slate-500">
                Multilingual Voice &amp; Text Assistant (English · हिन्दी · ಕನ್ನಡ)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeakReplies((v) => !v)}
              title={speakReplies ? 'Mute spoken responses' : 'Read responses aloud'}
              className={`p-2 rounded-lg border text-xs transition-colors ${
                speakReplies
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
              }`}
            >
              {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI assistant"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Language & Sample Prompts */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <Languages className="w-4 h-4 text-indigo-600" />
              <span className="font-medium">Language:</span>
              <select
                aria-label="Assistant language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'auto' | 'en' | 'hi' | 'kn')}
                className="border border-slate-200 rounded-lg px-2 py-1 bg-white text-xs font-medium text-slate-800"
              >
                <option value="auto">Auto-Detect (EN / HI / KN)</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((sp) => (
                <button
                  key={sp.lang}
                  type="button"
                  onClick={() => {
                    setInput(sp.text);
                    sendQuery(sp.text);
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 transition-colors"
                >
                  {sp.label}: “{sp.text.slice(0, 22)}…”
                </button>
              ))}
            </div>
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery(input);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={
                speechSupported
                  ? listening
                    ? 'Stop voice recording'
                    : 'Speak in English, Hindi, or Kannada'
                  : 'Voice input unavailable in this browser'
              }
              className={`shrink-0 p-3 rounded-xl border transition-colors ${
                listening
                  ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in English, Hindi, or Kannada (e.g., I lost my ID card near Library)..."
              className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white"
            >
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Searching...' : 'Ask'}
            </button>
          </form>

          {speechError && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {speechError}
            </p>
          )}

          {/* Assistant Response */}
          {response && (
            <div className="space-y-4 pt-2">
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-indigo-700">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Detected: {response.detected_language.toUpperCase()}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700">
                    {response.ai_mode === 'gemini' ? 'Gemini AI' : 'Smart Fallback Engine'}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{response.reply}</p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {response.suggested_action === 'report_lost' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onAction('report_lost');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      Open “I Lost Something” Form
                    </button>
                  )}
                  {response.suggested_action === 'report_found' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onAction('report_found');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      Open “I Found Something” Form
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAction('explore_map');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Explore 3D Campus
                  </button>
                </div>
              </div>

              {response.matching_reports.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Matching Live Database Reports ({response.matching_reports.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {response.matching_reports.map((hit) => (
                      <ReportCard
                        key={`${hit.report.report_type}-${hit.report.id}`}
                        report={hit.report}
                        highlightNote={`${Math.round(hit.relevance_score * 100)}% match · ${hit.match_reason}`}
                        onFocusOnMap={(bid) => {
                          onClose();
                          onFocusOnMap(bid);
                        }}
                        onNavigate={(bid) => {
                          onClose();
                          onNavigate(bid);
                        }}
                        onClaim={(rep) => {
                          onClose();
                          onClaim(rep);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
