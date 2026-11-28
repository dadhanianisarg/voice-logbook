import React, { useState, useEffect, useCallback, useRef } from 'react';
import i18n from './i18n.js';
import { MACHINES, INSPECTION_ITEMS } from './seedData.js';
import SupervisorDashboard from './components/SupervisorDashboard.jsx';
import { BrandMark, MicIcon, AlertIcon, DispatchIcon } from './components/Icons.jsx';
import { parseWithBackendFallback } from './parser.js';
import { decideSpeechAction } from './speechDecision.js';
import './App.css';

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

const DEMO_READBACK_PHRASES = ['haan', 'nahi', 'nahi, brake theek hai', 'no, brake is critical'];
const DEMO_PICK_PHRASES = ['brakes', 'टायर', 'hydraulic oil'];
const DEMO_STATUS_PHRASES = ['OK', 'warning', 'critical', 'theek hai'];

/* Check whether a transcript echoes the app's own last spoken prompt */
function isSelfEcho(transcriptText, lastPrompt) {
  if (!transcriptText || !lastPrompt) return false;
  const normT = transcriptText.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  const normP = lastPrompt.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  if (!normT || normT.length < 8) return false;
  return normT === normP || normP.includes(normT);
}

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
          <BrandMark size={24} />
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
      <div className="safety-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <AlertIcon size={16} />
        <span>{t.safetyBanner}</span>
      </div>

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
  const [correctingItem, setCorrectingItem] = useState(null);
  const [editingRowItem, setEditingRowItem] = useState(null);

  /* Refs for latest step/state so recognition callbacks never use stale closures */
  const stageRef = useRef('idle');
  const machineRef = useRef(null);
  const checkResultsRef = useRef([]);
  const pendingItemsRef = useRef([]);
  const correctingItemRef = useRef(null);
  const lastSpokenPromptRef = useRef('');
  const currentStepRef = useRef({ id: 0, label: 'idle' });
  const demoModeRef = useRef(demoMode);
  demoModeRef.current = demoMode;

  const recognitionRef = useRef(null);
  const isRecognizingRef = useRef(false);
  const failCountRef = useRef(0);
  const silenceTimerRef = useRef(null);
  const speakPauseTimerRef = useRef(null);
  const audioStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const processAlternativesRef = useRef(null);

  const clearTranscriptBuffers = useCallback(() => {
    setInterimTranscript('');
    setTranscript('');
    setAlternatives([]);
  }, []);

  const updateStepRef = useCallback((nextStage, nextPending = pendingItemsRef.current) => {
    clearTranscriptBuffers();
    const item = nextStage === 'inspection' ? nextPending[0] || null : null;
    const label = item ? `${nextStage}:${item}` : nextStage;
    currentStepRef.current = { id: currentStepRef.current.id + 1, label };
    console.log(`[speech] waiting step=${label}`);
  }, [clearTranscriptBuffers]);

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

  /* Speak text; stop any active recognition first, wait for end (max 3s) + 700ms pause */
  const speak = useCallback((text, langCode, onDone) => {
    stopListening();
    clearTimeout(speakPauseTimerRef.current);
    lastSpokenPromptRef.current = text || '';

    let finished = false;
    let maxTimerId = null;

    const scheduleDone = () => {
      if (finished) return;
      finished = true;
      if (maxTimerId) clearTimeout(maxTimerId);
      if (onDone) {
        speakPauseTimerRef.current = setTimeout(onDone, 700);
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

  /* Start speech recognition: one session at a time, no confidence gating, interim promoted on onend */
  const startListening = useCallback(() => {
    if (isRecognizingRef.current) {
      console.log('[speech] start skipped: recognition already running');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDemoMode(true);
      speak(t.micPermDenied, t.code);
      return;
    }

    const stepSnapshot = { ...currentStepRef.current };
    const recognition = new SpeechRecognition();
    recognition.lang = t.code;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 5;
    recognitionRef.current = recognition;
    isRecognizingRef.current = true;

    let gotFinal = false;
    let lastInterim = '';

    const retryUnclear = (reason) => {
      if (stepSnapshot.id !== currentStepRef.current.id) return;
      failCountRef.current += 1;
      console.log(`[speech] decision: rejected (${reason}), failCount=${failCountRef.current}`);
      if (failCountRef.current <= 2) {
        speak(t.noVoice, t.code, () => {
          if (stepSnapshot.id === currentStepRef.current.id && !demoModeRef.current) {
            startListening();
          }
        });
      }
    };

    recognition.onstart = () => {
      console.log(`[speech] start step=${stepSnapshot.label}`);
      if (stepSnapshot.id !== currentStepRef.current.id) {
        stopListening();
        return;
      }
      setListening(true);
      startMicMeter();
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalResult = null;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const topAlt = res[0];
        console.log('[speech] onresult', {
          isFinal: res.isFinal,
          transcript: topAlt?.transcript,
          confidence: topAlt?.confidence,
          step: currentStepRef.current.label,
        });
        if (res.isFinal) {
          finalResult = res;
        } else {
          interim += topAlt?.transcript || '';
        }
      }

      if (stepSnapshot.id !== currentStepRef.current.id) {
        console.log(`[speech] decision: ignored stale result (started=${stepSnapshot.label}, current=${currentStepRef.current.label})`);
        return;
      }

      if (!finalResult) {
        lastInterim = interim.trim();
        setInterimTranscript(lastInterim);
        return;
      }

      gotFinal = true;
      clearTimeout(silenceTimerRef.current);

      const alts = Array.from(finalResult).map((alt) => ({
        transcript: (alt.transcript || '').trim(),
        confidence: alt.confidence ?? 0,
      }));
      setAlternatives(alts);
      stopListening();

      const nonEmpty = alts.filter((a) => a.transcript.length > 0);
      if (nonEmpty.length === 0) {
        retryUnclear('empty final transcript');
        return;
      }

      if (isSelfEcho(nonEmpty[0].transcript, lastSpokenPromptRef.current)) {
        console.log(`[speech] ignored self-echo: "${nonEmpty[0].transcript}"`);
        if (stepSnapshot.id === currentStepRef.current.id && !demoModeRef.current) {
          speakPauseTimerRef.current = setTimeout(() => {
            if (stepSnapshot.id === currentStepRef.current.id) startListening();
          }, 400);
        }
        return;
      }

      setTranscript(nonEmpty[0].transcript);
      processAlternativesRef.current?.(nonEmpty);
    };

    recognition.onerror = (event) => {
      console.log(`[speech] onerror code=${event.error} step=${stepSnapshot.label}`);
      isRecognizingRef.current = false;
      recognitionRef.current = null;
      clearTimeout(silenceTimerRef.current);
      setListening(false);
      setInterimTranscript('');
      stopMicMeter();

      if (stepSnapshot.id !== currentStepRef.current.id) return;
      if (event.error === 'not-allowed') {
        setDemoMode(true);
        speak(t.micPermDenied, t.code);
        return;
      }
      if (event.error !== 'aborted') {
        retryUnclear(`onerror:${event.error}`);
      }
    };

    recognition.onend = () => {
      console.log(`[speech] onend step=${stepSnapshot.label} gotFinal=${gotFinal} lastInterim="${lastInterim}"`);
      isRecognizingRef.current = false;
      recognitionRef.current = null;
      clearTimeout(silenceTimerRef.current);
      setListening(false);
      setInterimTranscript('');
      stopMicMeter();

      if (stepSnapshot.id !== currentStepRef.current.id) return;
      if (!gotFinal) {
        if (lastInterim && !isSelfEcho(lastInterim, lastSpokenPromptRef.current)) {
          const promoted = [{ transcript: lastInterim, confidence: 0 }];
          setAlternatives(promoted);
          setTranscript(lastInterim);
          processAlternativesRef.current?.(promoted);
        } else {
          retryUnclear('onend without final or interim');
        }
      }
    };

    /* Silence timeout: 8 seconds */
    silenceTimerRef.current = setTimeout(() => {
      if (stepSnapshot.id !== currentStepRef.current.id) return;
      console.log(`[speech] silence timeout step=${stepSnapshot.label}`);
      stopListening();
      retryUnclear('silence timeout');
    }, 8000);

    try {
      recognition.start();
    } catch (err) {
      console.log(`[speech] start exception: ${err?.message}`);
      stopListening();
      setDemoMode(true);
    }
  }, [t, speak, startMicMeter, stopMicMeter, stopListening]);

  /* Confirm inspection & save to localStorage */
  const confirmInspection = useCallback((resultsOverride) => {
    const finalResults = resultsOverride || checkResultsRef.current;
    const currentMachine = machineRef.current;
    stageRef.current = 'done';
    updateStepRef('done');

    const record = {
      id: `insp-${Date.now()}`,
      machineId: currentMachine?.id,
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
        machineId: currentMachine?.id,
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
  }, [lang, t, speak, updateStepRef]);

  /* Read back summary and listen for confirmation */
  const doReadback = useCallback((results) => {
    const issues = results
      .filter((r) => r.status !== 'OK')
      .map((r) => `${t.inspectionItem[r.item]}: ${t.statusText[r.status]}`)
      .join(', ');
    speak(
      t.readback(issues),
      t.code,
      !demoModeRef.current ? () => startListening() : undefined
    );
  }, [t, speak, startListening]);

  /* Start inspection loop immediately when a machine is selected */
  const beginInspection = useCallback((selectedMachine) => {
    failCountRef.current = 0;
    const items = [...INSPECTION_ITEMS];
    machineRef.current = selectedMachine;
    pendingItemsRef.current = items;
    checkResultsRef.current = [];
    stageRef.current = 'inspection';
    updateStepRef('inspection', items);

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
      !demoModeRef.current ? () => startListening() : undefined
    );
  }, [t, speak, startListening, updateStepRef]);

  /* Transition helpers for explicit read-back correction state machine */
  const enterCorrectPick = useCallback((trigger) => {
    failCountRef.current = 0;
    correctingItemRef.current = null;
    stageRef.current = 'correct_pick';
    updateStepRef('correct_pick', []);
    setCorrectingItem(null);
    setEditingRowItem(null);
    setStage('correct_pick');
    console.log('[speech] state', { state: 'CORRECT_PICK', trigger, item: null, result: null });
    speak(
      t.whichItemToChange,
      t.code,
      !demoModeRef.current ? () => startListening() : undefined
    );
  }, [t, speak, startListening, updateStepRef]);

  const enterCorrectStatus = useCallback((item, trigger) => {
    failCountRef.current = 0;
    correctingItemRef.current = item;
    stageRef.current = 'correct_status';
    updateStepRef('correct_status', [item]);
    setCorrectingItem(item);
    setEditingRowItem(null);
    setStage('correct_status');
    console.log('[speech] state', { state: 'CORRECT_STATUS', trigger, item, result: null });
    speak(
      t.askCorrectStatus(t.inspectionItem[item]),
      t.code,
      !demoModeRef.current ? () => startListening() : undefined
    );
  }, [t, speak, startListening, updateStepRef]);

  const returnToReadback = useCallback((updatedResults, trigger, item, status) => {
    failCountRef.current = 0;
    correctingItemRef.current = null;
    checkResultsRef.current = updatedResults;
    stageRef.current = 'readback';
    updateStepRef('readback', []);
    setCheckResults(updatedResults);
    setCorrectingItem(null);
    setEditingRowItem(null);
    setStage('readback');
    console.log('[speech] state', { state: 'READBACK', trigger, item, result: status });
    doReadback(updatedResults);
  }, [doReadback, updateStepRef]);

  /* Unified decision pipeline for both live speech alternatives and demo mode */
  const processAlternatives = useCallback(async (alts) => {
    const activeStage = stageRef.current;
    const activePending = pendingItemsRef.current;
    const activeResults = checkResultsRef.current;
    const activeCorrectingItem = correctingItemRef.current;
    const stepSnapshotId = currentStepRef.current.id;

    let backendParsed = [];
    if (activeStage === 'inspection' && aiEnabled && alts.length > 0) {
      backendParsed = await parseWithBackendFallback(
        alts[0].transcript,
        lang,
        INSPECTION_ITEMS,
        (fellBack) => setUsedFallback(Boolean(aiEnabled && fellBack))
      );
      if (stepSnapshotId !== currentStepRef.current.id) return;
    }

    const decision = decideSpeechAction({
      stage: activeStage,
      alternatives: alts,
      pendingItems: activePending,
      currentResults: activeResults,
      correctingItem: activeCorrectingItem,
      backendParsed,
    });

    if (!decision.accepted) {
      console.log('[speech] answer', {
        step: currentStepRef.current.label,
        alternatives: alts,
        usedText: alts[0]?.transcript || '',
        parseResult: null,
        rule: decision.rule,
      });
      console.log(`[speech] decision: rejected (${decision.reason}) step=${currentStepRef.current.label}`);
      if (decision.isControlWord) {
        speak(t.controlWordReply, t.code, !demoModeRef.current ? () => startListening() : undefined);
        return;
      }
      if (activeStage === 'machine') {
        setMachineError(t.noMatchMachine);
        speak(t.noMatchMachine, t.code, !demoModeRef.current ? () => startListening() : undefined);
      } else if (
        activeStage === 'inspection' ||
        activeStage === 'correct_pick' ||
        activeStage === 'correct_status'
      ) {
        failCountRef.current += 1;
        if (failCountRef.current <= 2) {
          speak(t.noVoice, t.code, !demoModeRef.current ? () => startListening() : undefined);
        }
      }
      return;
    }

    failCountRef.current = 0;
    console.log('[speech] answer', {
      step: currentStepRef.current.label,
      alternatives: alts,
      usedText: decision.matchedTranscript || alts[0]?.transcript || '',
      parseResult: decision.results || decision.machine || decision.item || decision.action || null,
      rule: decision.rule,
    });
    console.log(`[speech] decision: accepted (${decision.reason}) step=${currentStepRef.current.label}`);

    if (activeStage === 'machine') {
      beginInspection(decision.machine);
      return;
    }

    if (activeStage === 'inspection') {
      checkResultsRef.current = decision.results;
      pendingItemsRef.current = decision.pendingItems;
      setCheckResults(decision.results);
      setPendingItems(decision.pendingItems);

      if (decision.nextStage === 'readback') {
        stageRef.current = 'readback';
        updateStepRef('readback', []);
        setStage('readback');
        console.log('[speech] state', { state: 'READBACK', trigger: 'inspection_complete', item: null, result: null });
        doReadback(decision.results);
      } else {
        updateStepRef('inspection', decision.pendingItems);
        const nextLabel = t.inspectionItem[decision.pendingItems[0]];
        speak(
          t.askItem(nextLabel),
          t.code,
          !demoModeRef.current ? () => startListening() : undefined
        );
      }
      return;
    }

    if (activeStage === 'readback') {
      if (decision.action === 'update') {
        returnToReadback(decision.results, 'voice:shortcut', null, 'updated');
      } else if (decision.action === 'pick_item') {
        enterCorrectPick('voice:nahi');
      } else if (decision.action === 'confirm') {
        confirmInspection(activeResults);
      }
      return;
    }

    if (activeStage === 'correct_pick') {
      enterCorrectStatus(decision.item, 'voice:pick_item');
      return;
    }

    if (activeStage === 'correct_status') {
      returnToReadback(decision.results, 'voice:correct_status', decision.item, decision.status);
    }
  }, [
    aiEnabled,
    lang,
    t,
    speak,
    startListening,
    beginInspection,
    doReadback,
    confirmInspection,
    updateStepRef,
    enterCorrectPick,
    enterCorrectStatus,
    returnToReadback,
  ]);

  processAlternativesRef.current = processAlternatives;

  const handleDemoInput = useCallback((phrase) => {
    setTranscript(phrase);
    setAlternatives([{ transcript: phrase, confidence: 1 }]);
    processAlternatives([{ transcript: phrase, confidence: 1 }]);
  }, [processAlternatives]);

  /* Handle mic button or "shift start" in idle stage */
  const startShift = useCallback(() => {
    if (stageRef.current !== 'idle') return;
    failCountRef.current = 0;
    stageRef.current = 'machine';
    updateStepRef('machine', []);
    setStage('machine');
    setMachineError('');
    setTranscript('');
    setAlternatives([]);
    speak(
      t.askMachine,
      t.code,
      !demoModeRef.current ? () => startListening() : undefined
    );
  }, [t, speak, startListening, updateStepRef]);

  /* Reset to start over */
  const resetFlow = useCallback(() => {
    stopListening();
    failCountRef.current = 0;
    stageRef.current = 'idle';
    machineRef.current = null;
    checkResultsRef.current = [];
    pendingItemsRef.current = [];
    updateStepRef('idle', []);
    setStage('idle');
    setMachine(null);
    setMachineError('');
    setCheckResults([]);
    setPendingItems([]);
    setTranscript('');
    setAlternatives([]);
    setAlertPreview(null);
    setUsedFallback(false);
  }, [stopListening, updateStepRef]);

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
            <MicIcon size={54} />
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
            onClick={() => startListening()}
            style={{ width: 100, height: 100 }}
          >
            <MicIcon size={38} />
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}
          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_MACHINE_PHRASES}
              onSelect={handleDemoInput}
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
            onClick={() => startListening()}
            style={{ width: 100, height: 100 }}
          >
            <MicIcon size={38} />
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
                    const item = pendingItemsRef.current[0];
                    const newResults = [
                      ...checkResultsRef.current,
                      { item, phrase: `[${t.statusText[s]}]`, status: s, note: '' },
                    ];
                    const newPending = pendingItemsRef.current.filter((i) => i !== item);
                    checkResultsRef.current = newResults;
                    pendingItemsRef.current = newPending;
                    setCheckResults(newResults);
                    setPendingItems(newPending);
                    if (newPending.length === 0) {
                      stageRef.current = 'readback';
                      updateStepRef('readback', []);
                      setStage('readback');
                      doReadback(newResults);
                    } else {
                      updateStepRef('inspection', newPending);
                      speak(
                        t.askItem(t.inspectionItem[newPending[0]]),
                        t.code,
                        !demoModeRef.current ? () => startListening() : undefined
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
              onSelect={handleDemoInput}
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
              <div key={r.item} style={{ margin: '4px 0' }}>
                <button
                  onClick={() => setEditingRowItem(editingRowItem === r.item ? null : r.item)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 16px',
                    minHeight: 'var(--btn-min)',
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
                    color: 'var(--text-primary)',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{t.inspectionItem[r.item]}</span>
                  <span
                    className={`badge badge--${r.status === 'Critical' ? 'critical' : r.status === 'Warning' ? 'warning' : 'ok'}`}
                  >
                    {t.statusText[r.status]}
                  </span>
                </button>
                {editingRowItem === r.item && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {['OK', 'Warning', 'Critical'].map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          const updated = checkResultsRef.current.map((row) =>
                            row.item === r.item ? { ...row, status: s, phrase: `[${t.statusText[s]}]` } : row
                          );
                          returnToReadback(updated, 'tap:row_status', r.item, s);
                        }}
                        style={{
                          minWidth: 'var(--btn-min)',
                          minHeight: 'var(--btn-min)',
                          padding: '10px 18px',
                          borderRadius: 10,
                          fontSize: 20,
                          fontWeight: 700,
                          background: s === 'OK' ? 'var(--ok)' : s === 'Warning' ? 'var(--warning)' : 'var(--critical)',
                          color: '#fff',
                        }}
                      >
                        {t.statusText[s]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() => startListening()}
            style={{ width: 90, height: 90 }}
          >
            <MicIcon size={34} />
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
              onClick={() => confirmInspection(checkResultsRef.current)}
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
              onClick={() => enterCorrectPick('tap:no_redo')}
            >
              ✗ {t.deny}
            </button>
          </div>

          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_READBACK_PHRASES}
              onSelect={handleDemoInput}
            />
          )}
        </div>
      )}

      {/* CORRECT_PICK: Pick which item to change */}
      {stage === 'correct_pick' && (
        <div className="hero" style={{ maxWidth: 560, gap: 16 }}>
          <h1 className="hero__heading">{t.whichItemToChange}</h1>
          <TranscriptBox
            t={t}
            interimTranscript={interimTranscript}
            transcript={transcript}
            alternatives={alternatives}
            debugMode={debugMode}
            onToggleDebug={() => setDebugMode((d) => !d)}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {INSPECTION_ITEMS.map((item) => (
              <button
                key={item}
                onClick={() => enterCorrectStatus(item, 'tap:pick_item')}
                style={{
                  minWidth: 140,
                  minHeight: 'var(--btn-min)',
                  padding: '12px 18px',
                  borderRadius: 12,
                  fontSize: 20,
                  fontWeight: 700,
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '2px solid var(--border)',
                }}
              >
                {t.inspectionItem[item]}
              </button>
            ))}
          </div>
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() => startListening()}
            style={{ width: 90, height: 90 }}
          >
            <MicIcon size={34} />
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}
          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_PICK_PHRASES}
              onSelect={handleDemoInput}
            />
          )}
        </div>
      )}

      {/* CORRECT_STATUS: Pick new status for the selected item */}
      {stage === 'correct_status' && correctingItem && (
        <div className="hero" style={{ maxWidth: 560, gap: 16 }}>
          <h1 className="hero__heading">
            {t.askCorrectStatus(t.inspectionItem[correctingItem])}
          </h1>
          <TranscriptBox
            t={t}
            interimTranscript={interimTranscript}
            transcript={transcript}
            alternatives={alternatives}
            debugMode={debugMode}
            onToggleDebug={() => setDebugMode((d) => !d)}
          />
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            {['OK', 'Warning', 'Critical'].map((s) => (
              <button
                key={s}
                onClick={() => {
                  const updated = checkResultsRef.current.map((r) =>
                    r.item === correctingItem
                      ? { ...r, status: s, phrase: `[${t.statusText[s]}]` }
                      : r
                  );
                  returnToReadback(updated, 'tap:correct_status', correctingItem, s);
                }}
                style={{
                  minWidth: 'var(--btn-min)',
                  minHeight: 'var(--btn-min)',
                  padding: '12px 24px',
                  borderRadius: 12,
                  fontSize: 20,
                  fontWeight: 700,
                  background: s === 'OK' ? 'var(--ok)' : s === 'Warning' ? 'var(--warning)' : 'var(--critical)',
                  color: '#fff',
                }}
              >
                {t.statusText[s]}
              </button>
            ))}
          </div>
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() => startListening()}
            style={{ width: 90, height: 90 }}
          >
            <MicIcon size={34} />
          </button>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)' }}>{t.micLangHint}</p>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}
          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_STATUS_PHRASES}
              onSelect={handleDemoInput}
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
                <DispatchIcon size={20} />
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
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                <AlertIcon size={20} />
                <span>{t.criticalWarning}</span>
              </div>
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
