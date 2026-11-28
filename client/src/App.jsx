import React, { useState, useEffect, useCallback, useRef } from 'react';
import i18n from './i18n.js';
import { MACHINES, INSPECTION_ITEMS } from './seedData.js';
import SupervisorDashboard from './components/SupervisorDashboard.jsx';
import {
  parseInspection,
  parseSingleItemAnswer,
  parseWithBackendFallback,
} from './parser.js';
import { matchMachine } from './machineMatcher.js';
import './App.css';

/* ---- Control-word detection ---- */
const CONTROL_WORDS = [
  'lift', 'stop', 'move', 'lower', 'swing', 'rotate',
  'hoist', 'upar', 'neeche', 'ruko', 'chalo',
];

function hasControlWord(text) {
  const lower = text.toLowerCase();
  return CONTROL_WORDS.some((w) => lower.split(/\s+/).includes(w));
}

/* ---- Read-back voice confirmation keywords ---- */
const CONFIRM_WORDS = ['haan', 'ha', 'yes', 'sahi', 'confirm', 'हाँ', 'हां', 'सही'];
const DENY_WORDS = ['nahi', 'नहीं', 'no'];

/* ---- Build consistent fault issue label (e.g. "Brakes: weak") ---- */
function formatFaultIssue(itemLabel, phrase) {
  const lower = (phrase || '').toLowerCase();
  const noteMap = [
    [['leak', 'लीक'], 'leak'],
    [['weak', 'कमजोर', 'कमज़ोर'], 'weak'],
    [['kam', 'low', 'कम'], 'low'],
    [['noise', 'awaaz', 'आवाज', 'आवाज़'], 'noise'],
    [['loose'], 'loose'],
    [['broken', 'toot', 'टूटा', 'crack'], 'broken'],
    [['kharab', 'खराब', 'fail', 'nahi'], 'fault'],
  ];
  for (const [words, label] of noteMap) {
    if (words.some((w) => lower.includes(w))) {
      return `${itemLabel}: ${label}`;
    }
  }
  return `${itemLabel}: issue`;
}

/* ---- Demo mode sample phrases ---- */
const DEMO_MACHINE_PHRASES = ['crane do', 'JCB 5', 'truck 7'];

const DEMO_INSPECTION_PHRASES = [
  'hydraulic oil leak ho raha hai aur brake weak lag raha hai',
  'hydraulic oil theek hai, left tyre pressure kam hai, brake thoda weak',
  'हाइड्रोलिक ऑयल ठीक है, टायर कम है और ब्रेक कमजोर है',
  'ठीक है',
  'all good',
  'boom mein awaaz aa rahi hai',
  'batti kharab hai lekin horn theek hai, safety helmet ok',
];

const DEMO_READBACK_PHRASES = ['haan', 'nahi, brake theek hai'];

/* ---- Main App ---- */
export default function App() {
  const [mode, setMode] = useState('operator');  // 'operator' | 'supervisor'
  const [lang, setLang] = useState('hi');         // 'hi' | 'en'
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [aiEnabled, setAiEnabled] = useState(false);
  const t = i18n[lang];

  useEffect(() => {
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.aiEnabled === 'boolean') {
          setAiEnabled(data.aiEnabled);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return (
    <div className="app">
      {/* Top bar */}
      <header className="topbar">
        <div className="topbar__title">
          <span className="icon">🎙️</span>
          {t.appTitle}
          <span
            className="badge"
            style={{
              fontSize: 12,
              background: aiEnabled ? 'rgba(0, 212, 170, 0.15)' : 'var(--bg-surface)',
              color: aiEnabled ? 'var(--accent)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
            }}
          >
            {aiEnabled ? t.aiModeBadge : t.keywordModeBadge}
          </span>
          {!isOnline && (
            <span className="simulated-badge" style={{ fontSize: 12 }}>
              {t.savedOffline}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Language selector */}
          <div className="lang-selector" style={{ padding: 0 }}>
            {Object.keys(i18n).map((k) => (
              <button
                key={k}
                className={`lang-btn ${lang === k ? 'lang-btn--active' : ''}`}
                onClick={() => setLang(k)}
                style={{ minWidth: 48, minHeight: 40, fontSize: 14 }}
              >
                {i18n[k].shortLabel}
              </button>
            ))}
          </div>
          {/* Mode toggle */}
          <div className="mode-toggle">
            <button
              className={`mode-toggle__btn ${mode === 'operator' ? 'mode-toggle__btn--active' : ''}`}
              onClick={() => setMode('operator')}
            >
              {t.operator}
            </button>
            <button
              className={`mode-toggle__btn ${mode === 'supervisor' ? 'mode-toggle__btn--active' : ''}`}
              onClick={() => setMode('supervisor')}
            >
              {t.supervisor}
            </button>
          </div>
        </div>
      </header>

      {/* Safety banner — always visible */}
      <div className="safety-banner">{t.safetyBanner}</div>

      {/* Route based on mode */}
      {mode === 'operator' ? (
        <OperatorFlow lang={lang} t={t} isOnline={isOnline} aiEnabled={aiEnabled} />
      ) : (
        <SupervisorDashboard lang={lang} />
      )}
    </div>
  );
}

/* ---- Live Mic Level Bar ---- */
function MicLevelBar({ level }) {
  return (
    <div
      style={{
        width: '100%',
        maxWidth: 260,
        height: 10,
        borderRadius: 6,
        background: 'var(--bg-surface)',
        overflow: 'hidden',
        border: '1px solid var(--border)',
      }}
      aria-hidden="true"
    >
      <div
        style={{
          width: `${Math.min(100, Math.max(4, level))}%`,
          height: '100%',
          background: 'var(--accent)',
          transition: 'width 60ms linear',
        }}
      />
    </div>
  );
}

/* ---- Transcript & Debug Readout ---- */
function TranscriptBox({ t, interimTranscript, transcript, alternatives, debugMode, onToggleDebug }) {
  return (
    <div style={{ width: '100%', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
      {interimTranscript && (
        <p style={{ color: 'var(--text-secondary)', fontSize: 20, fontStyle: 'italic' }}>
          {interimTranscript}
        </p>
      )}
      {transcript && (
        <p style={{ color: 'var(--accent)', fontSize: 20 }}>
          <strong>{t.heardLabel}</strong> "{transcript}"
        </p>
      )}
      <button
        onClick={onToggleDebug}
        style={{
          padding: '4px 12px',
          borderRadius: 6,
          fontSize: 13,
          fontWeight: 600,
          background: debugMode ? 'var(--accent)' : 'var(--bg-surface)',
          color: debugMode ? 'var(--bg-dark)' : 'var(--text-muted)',
          border: '1px solid var(--border)',
        }}
      >
        {t.debugToggle}
      </button>
      {debugMode && alternatives.length > 0 && (
        <div
          style={{
            width: '100%',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: 10,
            textAlign: 'left',
            fontSize: 14,
            color: 'var(--text-secondary)',
          }}
        >
          {alternatives.map((alt, idx) => (
            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>#{idx + 1}: "{alt.transcript}"</span>
              <span>{typeof alt.confidence === 'number' ? alt.confidence.toFixed(2) : '—'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---- Demo Mode Panel ---- */
function DemoPanel({ title, phrases, onSelect }) {
  return (
    <div
      style={{
        width: '100%',
        maxWidth: 560,
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: 16,
        marginTop: 8,
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--accent)', marginBottom: 12 }}>
        {title}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {phrases.map((phrase) => (
          <button
            key={phrase}
            onClick={() => onSelect(phrase)}
            style={{
              minWidth: 'var(--btn-min)',
              minHeight: 'var(--btn-min)',
              padding: '12px 16px',
              borderRadius: 10,
              fontSize: 20,
              fontWeight: 600,
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)',
              textAlign: 'left',
            }}
          >
            "{phrase}"
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---- Operator Flow ---- */
function OperatorFlow({ lang, t, isOnline, aiEnabled }) {
  /* Flow stages: idle → machine → inspection → readback → done */
  const [stage, setStage] = useState('idle');
  const [machine, setMachine] = useState(null);
  const [checkResults, setCheckResults] = useState([]);
  const [pendingItems, setPendingItems] = useState([]);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [transcript, setTranscript] = useState('');
  const [alternatives, setAlternatives] = useState([]);
  const [debugMode, setDebugMode] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [showMicBar, setShowMicBar] = useState(false);
  const [demoMode, setDemoMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !(window.SpeechRecognition || window.webkitSpeechRecognition);
  });
  const [alertPreview, setAlertPreview] = useState(null);
  const [machineError, setMachineError] = useState('');
  const [usedFallback, setUsedFallback] = useState(false);

  const recognitionRef = useRef(null);
  const isRecognizingRef = useRef(false);
  const stepEpochRef = useRef(0);
  const failCountRef = useRef(0);
  const silenceTimerRef = useRef(null);
  const speakPauseTimerRef = useRef(null);
  const audioStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  /* Stop Web Audio mic level meter */
  const stopMicMeter = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((tr) => tr.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setShowMicBar(false);
    setMicLevel(0);
  }, []);

  /* Start Web Audio mic level meter; fail silently so recognition still works */
  const startMicMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      audioStreamRef.current = stream;
      audioCtxRef.current = ctx;
      setShowMicBar(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((sum, v) => sum + v, 0) / data.length;
        setMicLevel(Math.round((avg / 128) * 100));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setShowMicBar(false);
    }
  }, []);

  /* Stop any active speech recognition session */
  const stopListening = useCallback(() => {
    clearTimeout(silenceTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
    }
    isRecognizingRef.current = false;
    setListening(false);
    setInterimTranscript('');
    stopMicMeter();
  }, [stopMicMeter]);

  useEffect(() => () => {
    clearTimeout(speakPauseTimerRef.current);
    stopListening();
  }, [stopListening]);

  /* Speak text; stop any active recognition first, wait for end (max 3s) + 300ms pause */
  const speak = useCallback((text, langCode, onDone) => {
    stopListening();
    clearTimeout(speakPauseTimerRef.current);

    let finished = false;
    let maxTimerId = null;

    const scheduleDone = () => {
      if (finished) return;
      finished = true;
      if (maxTimerId) clearTimeout(maxTimerId);
      if (onDone) {
        speakPauseTimerRef.current = setTimeout(onDone, 300);
      }
    };

    if (typeof window === 'undefined' || !window.speechSynthesis) {
      if (onDone) maxTimerId = setTimeout(scheduleDone, 50);
      return;
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = 0.95;

    if (onDone) {
      utter.onend = scheduleDone;
      utter.onerror = scheduleDone;
      maxTimerId = setTimeout(scheduleDone, 3000);
    }

    try {
      window.speechSynthesis.speak(utter);
    } catch {
      scheduleDone();
    }
  }, [stopListening]);

  /* Start speech recognition with interim results, 5 alternatives, and epoch guard */
  const startListening = useCallback((onResult) => {
    if (isRecognizingRef.current) return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDemoMode(true);
      speak(t.micPermDenied, t.code);
      return;
    }

    const myEpoch = stepEpochRef.current;
    const recognition = new SpeechRecognition();
    recognition.lang = t.code;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 5;
    recognitionRef.current = recognition;
    isRecognizingRef.current = true;

    const handleRetryOnUnclear = () => {
      if (myEpoch !== stepEpochRef.current) return;
      failCountRef.current += 1;
      if (failCountRef.current <= 2) {
        speak(t.noVoice, t.code, () => {
          if (myEpoch === stepEpochRef.current) {
            startListening(onResult);
          }
        });
      }
    };

    recognition.onstart = () => {
      if (myEpoch !== stepEpochRef.current) {
        stopListening();
        return;
      }
      setListening(true);
      startMicMeter();
    };

    recognition.onend = () => {
      isRecognizingRef.current = false;
      recognitionRef.current = null;
      clearTimeout(silenceTimerRef.current);
      setListening(false);
      setInterimTranscript('');
      stopMicMeter();
    };

    recognition.onresult = (event) => {
      if (myEpoch !== stepEpochRef.current) return;

      let interim = '';
      let finalResult = null;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (res.isFinal) {
          finalResult = res;
        } else {
          interim += res[0].transcript;
        }
      }

      if (!finalResult) {
        setInterimTranscript(interim);
        return;
      }

      const alts = Array.from(finalResult).map((alt) => ({
        transcript: (alt.transcript || '').trim(),
        confidence: alt.confidence,
      }));
      const top = alts[0] || { transcript: '', confidence: 0 };

      clearTimeout(silenceTimerRef.current);
      stopListening();
      setAlternatives(alts);

      const isUnclear =
        !top.transcript ||
        (typeof top.confidence === 'number' && top.confidence < 0.3);

      if (isUnclear) {
        handleRetryOnUnclear();
        return;
      }

      failCountRef.current = 0;
      setTranscript(top.transcript);
      onResult(top.transcript, alts);
    };

    recognition.onerror = (event) => {
      isRecognizingRef.current = false;
      recognitionRef.current = null;
      clearTimeout(silenceTimerRef.current);
      setListening(false);
      setInterimTranscript('');
      stopMicMeter();

      if (myEpoch !== stepEpochRef.current) return;
      if (event.error === 'not-allowed') {
        setDemoMode(true);
        speak(t.micPermDenied, t.code);
        return;
      }
      if (event.error !== 'aborted') {
        handleRetryOnUnclear();
      }
    };

    /* Silence timeout: 8 seconds */
    silenceTimerRef.current = setTimeout(() => {
      if (myEpoch !== stepEpochRef.current) return;
      stopListening();
      handleRetryOnUnclear();
    }, 8000);

    try {
      recognition.start();
    } catch {
      stopListening();
      setDemoMode(true);
    }
  }, [t, speak, startMicMeter, stopMicMeter, stopListening]);

  /* Confirm inspection & save to localStorage */
  const confirmInspection = useCallback((resultsOverride) => {
    stepEpochRef.current += 1;
    const finalResults = resultsOverride || checkResults;
    const record = {
      id: `insp-${Date.now()}`,
      machineId: machine?.id,
      operator: t.currentOperator,
      timestamp: new Date().toISOString(),
      items: finalResults,
    };
    const saved = JSON.parse(localStorage.getItem('vl_inspections') || '[]');
    saved.push(record);
    localStorage.setItem('vl_inspections', JSON.stringify(saved));

    const faults = JSON.parse(localStorage.getItem('vl_faults') || '[]');
    const issues = finalResults.filter((r) => r.status !== 'OK');

    const newFaults = issues.map((issue) => {
      const label = t.inspectionItem[issue.item];
      const reason = issue.status === 'Critical' ? 'safety-critical fault' : 'needs attention';
      const defaultSummary = `${label}: "${issue.phrase}" — ${reason} (${issue.status})`;
      return {
        id: `fault-${Date.now()}-${issue.item}`,
        machineId: machine?.id,
        operator: t.currentOperator,
        issue: formatFaultIssue(label, issue.phrase),
        phrase: issue.phrase,
        summary: defaultSummary,
        severity: issue.severity || issue.status,
        time: new Date().toISOString(),
        status: 'Open',
        _rawItem: issue.item,
      };
    });

    newFaults.forEach(({ _rawItem, ...clean }) => faults.push(clean));
    localStorage.setItem('vl_faults', JSON.stringify(faults));

    /* Asynchronously enrich fault summaries via /api/summarize */
    if (newFaults.length > 0) {
      Promise.all(
        newFaults.map(async (nf) => {
          try {
            const res = await fetch('/api/summarize', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                item: nf._rawItem,
                status: nf.severity,
                phrase: nf.phrase,
                language: lang,
              }),
            });
            if (!res.ok) return null;
            const data = await res.json();
            return data?.summary ? { id: nf.id, summary: data.summary } : null;
          } catch {
            return null;
          }
        })
      ).then((updates) => {
        const valid = updates.filter(Boolean);
        if (valid.length === 0) return;
        const stored = JSON.parse(localStorage.getItem('vl_faults') || '[]');
        const next = stored.map((f) => {
          const hit = valid.find((u) => u.id === f.id);
          return hit ? { ...f, summary: hit.summary } : f;
        });
        localStorage.setItem('vl_faults', JSON.stringify(next));
      });
    }

    if (issues.length > 0) {
      const alertMsg = issues
        .map((i) => formatFaultIssue(t.inspectionItem[i.item], i.phrase))
        .join('\n');
      setAlertPreview(alertMsg);
      const hasCritical = issues.some((i) => i.status === 'Critical');
      speak(
        t.alertSent,
        t.code,
        hasCritical ? () => speak(t.criticalWarning, t.code) : undefined
      );
    }

    setStage('done');
  }, [machine, checkResults, t, speak]);

  /* Handle voice or demo input during read-back across alternatives */
  const handleReadbackInput = useCallback((text, currentResults, alts) => {
    const candidates = alts && alts.length > 0 ? alts.map((a) => a.transcript) : [text];
    if (candidates.some((c) => hasControlWord(c))) {
      speak(t.controlWordReply, t.code);
      return;
    }

    setTranscript(text);

    for (const candidate of candidates) {
      const words = candidate.toLowerCase().split(/[\s,]+/);
      if (DENY_WORDS.some((w) => words.includes(w))) {
        const parsed = parseInspection(candidate);
        if (parsed.length > 0) {
          stepEpochRef.current += 1;
          const updated = currentResults.map((r) => {
            const match = parsed.find((p) => p.item === r.item);
            return match ? { ...r, status: match.status, phrase: match.phrase } : r;
          });
          setCheckResults(updated);
          const issues = updated
            .filter((r) => r.status !== 'OK')
            .map((r) => `${t.inspectionItem[r.item]}: ${t.statusText[r.status]}`)
            .join(', ');
          speak(
            t.readback(issues),
            t.code,
            !demoMode ? () => startListening((nextText, nextAlts) => handleReadbackInput(nextText, updated, nextAlts)) : undefined
          );
        } else {
          speak(
            t.whichItemToChange,
            t.code,
            !demoMode
              ? () => startListening((nextText, nextAlts) => handleReadbackInput(nextText, currentResults, nextAlts))
              : undefined
          );
        }
        return;
      }

      if (CONFIRM_WORDS.some((w) => words.includes(w))) {
        confirmInspection(currentResults);
        return;
      }
    }
  }, [t, demoMode, speak, startListening, confirmInspection]);

  /* Read back summary and listen for confirmation */
  const doReadback = useCallback((results) => {
    const issues = results
      .filter((r) => r.status !== 'OK')
      .map((r) => `${t.inspectionItem[r.item]}: ${t.statusText[r.status]}`)
      .join(', ');
    speak(
      t.readback(issues),
      t.code,
      !demoMode ? () => startListening((text, alts) => handleReadbackInput(text, results, alts)) : undefined
    );
  }, [t, demoMode, speak, startListening, handleReadbackInput]);

  /* Shared transcript pipeline for inspection answers (real mic & demo mode) */
  const processInspectionTranscript = useCallback(async (text, currentPending, currentResults, alts) => {
    const candidates = alts && alts.length > 0 ? alts.map((a) => a.transcript) : [text];
    if (candidates.some((c) => hasControlWord(c))) {
      speak(t.controlWordReply, t.code);
      return;
    }

    stepEpochRef.current += 1;
    setTranscript(text);

    /* Try backend/local parser across alternatives and pick the first valid item match */
    let parsed = await parseWithBackendFallback(
      candidates[0],
      lang,
      INSPECTION_ITEMS,
      (fellBack) => setUsedFallback(Boolean(aiEnabled && fellBack))
    );
    if (parsed.length === 0) {
      for (let i = 1; i < candidates.length; i += 1) {
        const altParsed = parseInspection(candidates[i]);
        if (altParsed.length > 0) {
          parsed = altParsed;
          break;
        }
      }
    }

    const newResults = [...currentResults];
    let newPending = [...currentPending];

    if (parsed.length > 0) {
      parsed.forEach((p) => {
        if (!newResults.find((r) => r.item === p.item)) {
          newResults.push(p);
        }
        newPending = newPending.filter((i) => i !== p.item);
      });
    } else if (currentPending.length > 0) {
      const item = currentPending[0];
      const single = parseSingleItemAnswer(item, candidates);
      if (single) newResults.push(single);
      newPending = newPending.filter((i) => i !== item);
    }

    setCheckResults(newResults);
    setPendingItems(newPending);

    if (newPending.length === 0) {
      setStage('readback');
      doReadback(newResults);
    } else {
      const nextLabel = t.inspectionItem[newPending[0]];
      speak(
        t.askItem(nextLabel),
        t.code,
        !demoMode
          ? () =>
              startListening((nextText, nextAlts) =>
                processInspectionTranscript(nextText, newPending, newResults, nextAlts)
              )
          : undefined
      );
    }
  }, [lang, t, demoMode, speak, doReadback, startListening]);

  /* Start inspection loop immediately when a machine is selected */
  const beginInspection = useCallback((selectedMachine) => {
    stepEpochRef.current += 1;
    failCountRef.current = 0;
    const items = [...INSPECTION_ITEMS];
    setMachine(selectedMachine);
    setMachineError('');
    setTranscript('');
    setAlternatives([]);
    setPendingItems(items);
    setCheckResults([]);
    setStage('inspection');

    const prompt = `${t.machineConfirm(selectedMachine.name)} ${t.askItem(t.inspectionItem[items[0]])}`;
    speak(
      prompt,
      t.code,
      !demoMode ? () => startListening((text, alts) => processInspectionTranscript(text, items, [], alts)) : undefined
    );
  }, [t, demoMode, speak, startListening, processInspectionTranscript]);

  /* Machine selection transcript pipeline across alternatives */
  const handleMachineInput = useCallback((text, alts) => {
    const candidates = alts && alts.length > 0 ? alts.map((a) => a.transcript) : [text];
    setTranscript(text);

    if (candidates.some((c) => hasControlWord(c))) {
      speak(t.controlWordReply, t.code);
      return;
    }

    let found = null;
    for (const candidate of candidates) {
      found = matchMachine(candidate);
      if (found) break;
    }

    if (found) {
      beginInspection(found);
    } else {
      setMachineError(t.noMatchMachine);
      speak(
        t.noMatchMachine,
        t.code,
        !demoMode ? () => startListening((nextText, nextAlts) => handleMachineInput(nextText, nextAlts)) : undefined
      );
    }
  }, [t, demoMode, speak, startListening, beginInspection]);

  /* Handle mic button or "shift start" in idle stage */
  const startShift = useCallback(() => {
    if (stage !== 'idle') return;
    stepEpochRef.current += 1;
    failCountRef.current = 0;
    setStage('machine');
    setMachineError('');
    setTranscript('');
    setAlternatives([]);
    speak(
      t.askMachine,
      t.code,
      !demoMode ? () => startListening((text, alts) => handleMachineInput(text, alts)) : undefined
    );
  }, [stage, t, demoMode, speak, startListening, handleMachineInput]);

  /* Reset to start over */
  const resetFlow = useCallback(() => {
    stepEpochRef.current += 1;
    stopListening();
    failCountRef.current = 0;
    setStage('idle');
    setMachine(null);
    setMachineError('');
    setCheckResults([]);
    setPendingItems([]);
    setTranscript('');
    setAlternatives([]);
    setAlertPreview(null);
  }, [stopListening]);

  /* ---- Render ---- */
  return (
    <div className="main-content">
      {/* IDLE: Giant mic button + Demo mode toggle */}
      {stage === 'idle' && (
        <div className="hero">
          <h1 className="hero__heading">{t.tapToStart}</h1>
          <p className="hero__sub">{t.orSay}</p>
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={startShift}
            aria-label={t.startShiftAria}
          >
            🎤
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>

          <button
            onClick={() => setDemoMode((d) => !d)}
            style={{
              minHeight: 'var(--btn-min)',
              padding: '12px 24px',
              borderRadius: 12,
              fontSize: 20,
              fontWeight: 600,
              background: demoMode ? 'var(--accent)' : 'var(--bg-surface)',
              color: demoMode ? 'var(--bg-dark)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
            }}
          >
            {demoMode ? t.demoModeOn : t.demoMode}
          </button>

          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={['shift start']}
              onSelect={startShift}
            />
          )}
        </div>
      )}

      {/* MACHINE: Ask for machine number */}
      {stage === 'machine' && (
        <div className="hero" style={{ maxWidth: 560 }}>
          <h1 className="hero__heading">{t.askMachine}</h1>
          <TranscriptBox
            t={t}
            interimTranscript={interimTranscript}
            transcript={transcript}
            alternatives={alternatives}
            debugMode={debugMode}
            onToggleDebug={() => setDebugMode((d) => !d)}
          />
          {machineError && (
            <p style={{ color: 'var(--warning)', fontSize: 20, fontWeight: 600 }}>
              {machineError}
            </p>
          )}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            {MACHINES.map((m) => (
              <button
                key={m.id}
                className="lang-btn"
                style={{
                  minWidth: 120,
                  minHeight: 'var(--btn-min)',
                  fontSize: 20,
                  fontWeight: 700,
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '2px solid var(--border)',
                  borderRadius: 12,
                }}
                onClick={() => beginInspection(m)}
              >
                {m.name}
              </button>
            ))}
          </div>
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() => startListening((text, alts) => handleMachineInput(text, alts))}
            style={{ width: 100, height: 100, fontSize: 40 }}
          >
            🎤
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}
          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_MACHINE_PHRASES}
              onSelect={(phrase) => handleMachineInput(phrase)}
            />
          )}
        </div>
      )}

      {/* INSPECTION: Ask items one by one */}
      {stage === 'inspection' && (
        <div className="hero" style={{ maxWidth: 560 }}>
          {pendingItems.length > 0 && (
            <>
              <h1 className="hero__heading">
                {t.askItem(t.inspectionItem[pendingItems[0]])}
              </h1>
              <p className="hero__sub" style={{ fontSize: 20 }}>
                {t.itemsDone(checkResults.length, INSPECTION_ITEMS.length)}
                {usedFallback && (
                  <span className="simulated-badge" style={{ marginLeft: 10 }}>
                    {t.keywordFallbackBadge}
                  </span>
                )}
              </p>
            </>
          )}
          <TranscriptBox
            t={t}
            interimTranscript={interimTranscript}
            transcript={transcript}
            alternatives={alternatives}
            debugMode={debugMode}
            onToggleDebug={() => setDebugMode((d) => !d)}
          />
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() =>
              startListening((text, alts) =>
                processInspectionTranscript(text, pendingItems, checkResults, alts)
              )
            }
            style={{ width: 100, height: 100, fontSize: 40 }}
          >
            🎤
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}

          {/* Tap fallback buttons */}
          {pendingItems.length > 0 && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
              {['OK', 'Warning', 'Critical'].map((s) => (
                <button
                  key={s}
                  style={{
                    minWidth: 'var(--btn-min)',
                    minHeight: 'var(--btn-min)',
                    padding: '12px 24px',
                    borderRadius: 12,
                    fontSize: 20,
                    fontWeight: 700,
                    background:
                      s === 'OK'
                        ? 'var(--ok)'
                        : s === 'Warning'
                        ? 'var(--warning)'
                        : 'var(--critical)',
                    color: '#fff',
                  }}
                  onClick={() => {
                    stepEpochRef.current += 1;
                    const item = pendingItems[0];
                    const newResults = [
                      ...checkResults,
                      { item, phrase: `[${t.statusText[s]}]`, status: s, note: '' },
                    ];
                    const newPending = pendingItems.filter((i) => i !== item);
                    setCheckResults(newResults);
                    setPendingItems(newPending);
                    if (newPending.length === 0) {
                      setStage('readback');
                      doReadback(newResults);
                    } else {
                      speak(
                        t.askItem(t.inspectionItem[newPending[0]]),
                        t.code,
                        !demoMode
                          ? () =>
                              startListening((nextText, nextAlts) =>
                                processInspectionTranscript(nextText, newPending, newResults, nextAlts)
                              )
                          : undefined
                      );
                    }
                  }}
                >
                  {t.statusText[s]}
                </button>
              ))}
            </div>
          )}

          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_INSPECTION_PHRASES}
              onSelect={(phrase) =>
                processInspectionTranscript(phrase, pendingItems, checkResults)
              }
            />
          )}
        </div>
      )}

      {/* READBACK: Show checklist and ask for voice or tap confirmation */}
      {stage === 'readback' && (
        <div className="hero" style={{ maxWidth: 560, gap: 16 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700 }}>
            {t.inspectionSummary(machine?.name)}
          </h2>
          <TranscriptBox
            t={t}
            interimTranscript={interimTranscript}
            transcript={transcript}
            alternatives={alternatives}
            debugMode={debugMode}
            onToggleDebug={() => setDebugMode((d) => !d)}
          />
          <div style={{ width: '100%', textAlign: 'left' }}>
            {checkResults.map((r) => (
              <div
                key={r.item}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 16px',
                  margin: '4px 0',
                  borderRadius: 10,
                  background:
                    r.status === 'OK'
                      ? 'rgba(46,204,113,0.1)'
                      : r.status === 'Warning'
                      ? 'rgba(243,156,18,0.1)'
                      : 'rgba(231,76,60,0.15)',
                  border: `1px solid ${
                    r.status === 'OK'
                      ? 'var(--ok)'
                      : r.status === 'Warning'
                      ? 'var(--warning)'
                      : 'var(--critical)'
                  }`,
                }}
              >
                <span style={{ fontWeight: 600 }}>{t.inspectionItem[r.item]}</span>
                <span
                  className={`badge badge--${r.status === 'Critical' ? 'critical' : r.status === 'Warning' ? 'warning' : 'ok'}`}
                >
                  {t.statusText[r.status]}
                </span>
              </div>
            ))}
          </div>

          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() =>
              startListening((text, alts) => handleReadbackInput(text, checkResults, alts))
            }
            style={{ width: 90, height: 90, fontSize: 36 }}
          >
            🎤
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}

          {/* Confirmation tap buttons */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              style={{
                minWidth: 'var(--btn-min)',
                minHeight: 'var(--btn-min)',
                padding: '14px 32px',
                borderRadius: 12,
                fontSize: 20,
                fontWeight: 700,
                background: 'var(--ok)',
                color: '#fff',
              }}
              onClick={() => confirmInspection(checkResults)}
            >
              ✓ {t.confirm}
            </button>
            <button
              style={{
                minWidth: 'var(--btn-min)',
                minHeight: 'var(--btn-min)',
                padding: '14px 32px',
                borderRadius: 12,
                fontSize: 20,
                fontWeight: 700,
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '2px solid var(--border)',
              }}
              onClick={() => {
                stepEpochRef.current += 1;
                setPendingItems([...INSPECTION_ITEMS]);
                setCheckResults([]);
                setStage('inspection');
                speak(
                  t.askItem(t.inspectionItem[INSPECTION_ITEMS[0]]),
                  t.code,
                  !demoMode
                    ? () =>
                        startListening((text, alts) =>
                          processInspectionTranscript(text, [...INSPECTION_ITEMS], [], alts)
                        )
                    : undefined
                );
              }}
            >
              ✗ {t.deny}
            </button>
          </div>

          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_READBACK_PHRASES}
              onSelect={(phrase) => handleReadbackInput(phrase, checkResults)}
            />
          )}
        </div>
      )}

      {/* DONE: Submission complete */}
      {stage === 'done' && (
        <div className="hero" style={{ gap: 16 }}>
          <h1 className="hero__heading" style={{ color: 'var(--ok)' }}>
            {t.inspectionSaved}
            {!isOnline && (
              <span className="simulated-badge" style={{ fontSize: 13 }}>
                {t.savedOffline}
              </span>
            )}
          </h1>
          <p style={{ fontSize: 20, color: 'var(--text-secondary)' }}>
            {machine?.name} · {new Date().toLocaleTimeString(t.code)}
          </p>

          {/* Alert preview */}
          {alertPreview && (
            <div
              style={{
                width: '100%',
                maxWidth: 400,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 16,
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 24 }}>📱</span>
                <strong>{t.whatsappPreview}</strong>
                <span className="simulated-badge">{t.simulated}</span>
              </div>
              <p style={{ whiteSpace: 'pre-line', color: 'var(--text-secondary)', fontSize: 16 }}>
                {alertPreview}
              </p>
              <p style={{ fontSize: 14, color: 'var(--accent)', marginTop: 8 }}>
                {t.alertSent}
              </p>
            </div>
          )}

          {/* Critical safety warning */}
          {checkResults.some((r) => r.status === 'Critical') && (
            <div
              style={{
                width: '100%',
                maxWidth: 400,
                background: 'rgba(231,76,60,0.1)',
                border: '1px solid var(--critical)',
                borderRadius: 12,
                padding: 16,
                textAlign: 'center',
                fontSize: 18,
                color: 'var(--critical)',
                fontWeight: 600,
              }}
            >
              🚨 {t.criticalWarning}
            </div>
          )}

          {/* New inspection button */}
          <button
            style={{
              minWidth: 'var(--btn-min)',
              minHeight: 'var(--btn-min)',
              padding: '14px 32px',
              borderRadius: 12,
              fontSize: 20,
              fontWeight: 700,
              background: 'var(--accent)',
              color: 'var(--bg-dark)',
              marginTop: 16,
            }}
            onClick={resetFlow}
          >
            {t.newInspection}
          </button>
        </div>
      )}
    </div>
  );
}
