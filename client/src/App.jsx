import React, { useState, useEffect, useCallback, useRef } from 'react';
import i18n from './i18n.js';
import { MACHINES, INSPECTION_ITEMS } from './seedData.js';
import SupervisorDashboard from './components/SupervisorDashboard.jsx';
import {
  parseInspection,
  parseWithBackendFallback,
  classifyClauseStatus,
} from './parser.js';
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

/* ---- TTS helper ---- */
function speak(text, langCode) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = langCode;
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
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
  const t = i18n[lang];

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
        <OperatorFlow lang={lang} t={t} isOnline={isOnline} />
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
function OperatorFlow({ lang, t, isOnline }) {
  /* Flow stages: idle → machine → inspection → readback → done */
  const [stage, setStage] = useState('idle');
  const [machine, setMachine] = useState(null);
  const [checkResults, setCheckResults] = useState([]);
  const [pendingItems, setPendingItems] = useState([]);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [showMicBar, setShowMicBar] = useState(false);
  const [demoMode, setDemoMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !(window.SpeechRecognition || window.webkitSpeechRecognition);
  });
  const [alertPreview, setAlertPreview] = useState(null);

  const recognitionRef = useRef(null);
  const failCountRef = useRef(0);
  const silenceTimerRef = useRef(null);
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

  useEffect(() => () => stopMicMeter(), [stopMicMeter]);

  /* Start speech recognition */
  const startListening = useCallback((onResult) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDemoMode(true);
      speak(t.micPermDenied, t.code);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = t.code;
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setListening(true);
      startMicMeter();
    };
    recognition.onend = () => {
      setListening(false);
      stopMicMeter();
    };

    recognition.onresult = (event) => {
      const result = event.results[0][0].transcript;
      setTranscript(result);
      failCountRef.current = 0;
      clearTimeout(silenceTimerRef.current);
      stopMicMeter();
      onResult(result);
    };

    recognition.onerror = (event) => {
      setListening(false);
      stopMicMeter();
      if (event.error === 'not-allowed') {
        setDemoMode(true);
        speak(t.micPermDenied, t.code);
        return;
      }
      failCountRef.current += 1;
      if (failCountRef.current <= 2) {
        speak(t.noVoice, t.code);
      }
    };

    /* Silence timeout: 8 seconds */
    silenceTimerRef.current = setTimeout(() => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        stopMicMeter();
        speak(t.noVoice, t.code);
      }
    }, 8000);

    try {
      recognition.start();
    } catch {
      stopMicMeter();
      setDemoMode(true);
    }
  }, [t, startMicMeter, stopMicMeter]);

  /* Confirm inspection & save to localStorage */
  const confirmInspection = useCallback((resultsOverride) => {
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

    issues.forEach((issue) => {
      faults.push({
        id: `fault-${Date.now()}-${issue.item}`,
        machineId: machine?.id,
        operator: t.currentOperator,
        issue: formatFaultIssue(t.inspectionItem[issue.item], issue.phrase),
        phrase: issue.phrase,
        severity: issue.severity || issue.status,
        time: new Date().toISOString(),
        status: 'Open',
      });
    });
    localStorage.setItem('vl_faults', JSON.stringify(faults));

    if (issues.length > 0) {
      const alertMsg = issues
        .map((i) => formatFaultIssue(t.inspectionItem[i.item], i.phrase))
        .join('\n');
      setAlertPreview(alertMsg);
      speak(t.alertSent, t.code);

      if (issues.some((i) => i.status === 'Critical')) {
        setTimeout(() => speak(t.criticalWarning, t.code), 2000);
      }
    }

    setStage('done');
  }, [machine, checkResults, t]);

  /* Handle voice or demo input during read-back */
  const handleReadbackInput = useCallback((text, currentResults) => {
    if (hasControlWord(text)) {
      speak(t.controlWordReply, t.code);
      return;
    }

    setTranscript(text);
    const lower = text.toLowerCase();
    const words = lower.split(/[\s,]+/);
    const hasDeny = DENY_WORDS.some((w) => words.includes(w));
    const hasConfirm = CONFIRM_WORDS.some((w) => words.includes(w));

    if (hasDeny) {
      const parsed = parseInspection(text);
      if (parsed.length > 0) {
        const updated = currentResults.map((r) => {
          const match = parsed.find((p) => p.item === r.item);
          return match ? { ...r, status: match.status, phrase: match.phrase } : r;
        });
        setCheckResults(updated);
        const issues = updated
          .filter((r) => r.status !== 'OK')
          .map((r) => `${t.inspectionItem[r.item]}: ${t.statusText[r.status]}`)
          .join(', ');
        speak(t.readback(issues), t.code);
        if (!demoMode) {
          setTimeout(() => startListening((nextText) => handleReadbackInput(nextText, updated)), 2000);
        }
      } else {
        speak(t.whichItemToChange, t.code);
        if (!demoMode) {
          setTimeout(() => startListening((nextText) => handleReadbackInput(nextText, currentResults)), 1500);
        }
      }
      return;
    }

    if (hasConfirm) {
      confirmInspection(currentResults);
    }
  }, [t, demoMode, startListening, confirmInspection]);

  /* Read back summary and listen for confirmation */
  const doReadback = useCallback((results) => {
    const issues = results
      .filter((r) => r.status !== 'OK')
      .map((r) => `${t.inspectionItem[r.item]}: ${t.statusText[r.status]}`)
      .join(', ');
    speak(t.readback(issues), t.code);
    if (!demoMode) {
      setTimeout(() => {
        startListening((text) => handleReadbackInput(text, results));
      }, 2000);
    }
  }, [t, demoMode, startListening, handleReadbackInput]);

  /* Shared transcript pipeline for inspection answers (real mic & demo mode) */
  const processInspectionTranscript = useCallback(async (text, currentPending, currentResults) => {
    if (hasControlWord(text)) {
      speak(t.controlWordReply, t.code);
      return;
    }

    setTranscript(text);
    const parsed = await parseWithBackendFallback(text, lang, INSPECTION_ITEMS);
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
      const status = classifyClauseStatus(item, text);
      newResults.push({ item, phrase: text, status, note: '' });
      newPending = newPending.filter((i) => i !== item);
    }

    setCheckResults(newResults);
    setPendingItems(newPending);

    if (newPending.length === 0) {
      setStage('readback');
      setTimeout(() => doReadback(newResults), 500);
    } else {
      const nextLabel = t.inspectionItem[newPending[0]];
      setTimeout(() => speak(t.askItem(nextLabel), t.code), 500);
      if (!demoMode) {
        setTimeout(() => {
          startListening((nextText) =>
            processInspectionTranscript(nextText, newPending, newResults)
          );
        }, 2000);
      }
    }
  }, [lang, t, demoMode, doReadback, startListening]);

  /* Start inspection loop for a selected machine */
  const beginInspection = useCallback((selectedMachine) => {
    setMachine(selectedMachine);
    setTranscript('');
    speak(t.machineConfirm(selectedMachine.name), t.code);
    setTimeout(() => {
      const items = [...INSPECTION_ITEMS];
      setPendingItems(items);
      setCheckResults([]);
      setStage('inspection');
      speak(t.askItem(t.inspectionItem[items[0]]), t.code);
      if (!demoMode) {
        setTimeout(() => {
          startListening((text) => processInspectionTranscript(text, items, []));
        }, 1500);
      }
    }, 1500);
  }, [t, demoMode, startListening, processInspectionTranscript]);

  /* Machine selection transcript pipeline (real mic & demo mode) */
  const handleMachineInput = useCallback((text) => {
    const lower = text.toLowerCase();
    setTranscript(text);

    if (hasControlWord(text)) {
      speak(t.controlWordReply, t.code);
      return;
    }

    const found = MACHINES.find((m) =>
      m.aliases.some((a) => lower.includes(a)) || lower.includes(m.name.toLowerCase())
    );

    if (found) {
      beginInspection(found);
    } else {
      speak(t.noMatchMachine, t.code);
    }
  }, [t, beginInspection]);

  /* Handle mic button or "shift start" in idle stage */
  const startShift = useCallback(() => {
    if (stage !== 'idle') return;
    setStage('machine');
    setTranscript('');
    speak(t.askMachine, t.code);
    if (!demoMode) {
      setTimeout(() => {
        startListening((text) => handleMachineInput(text));
      }, 1500);
    }
  }, [stage, t, demoMode, startListening, handleMachineInput]);

  /* Reset to start over */
  const resetFlow = useCallback(() => {
    setStage('idle');
    setMachine(null);
    setCheckResults([]);
    setPendingItems([]);
    setTranscript('');
    setAlertPreview(null);
  }, []);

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
          {transcript && (
            <p style={{ color: 'var(--accent)', fontSize: 20 }}>
              "{transcript}"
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
            onClick={() => startListening(handleMachineInput)}
            style={{ width: 100, height: 100, fontSize: 40 }}
          >
            🎤
          </button>
          {listening && showMicBar && <MicLevelBar level={micLevel} />}
          {demoMode && (
            <DemoPanel
              title={t.demoPanelTitle}
              phrases={DEMO_MACHINE_PHRASES}
              onSelect={handleMachineInput}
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
              </p>
            </>
          )}
          {transcript && (
            <p style={{ color: 'var(--accent)', fontSize: 20 }}>
              "{transcript}"
            </p>
          )}
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={() =>
              startListening((text) =>
                processInspectionTranscript(text, pendingItems, checkResults)
              )
            }
            style={{ width: 100, height: 100, fontSize: 40 }}
          >
            🎤
          </button>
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
                      setTimeout(() => doReadback(newResults), 500);
                    } else {
                      setTimeout(() => speak(t.askItem(t.inspectionItem[newPending[0]]), t.code), 300);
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
          {transcript && (
            <p style={{ color: 'var(--accent)', fontSize: 20 }}>
              "{transcript}"
            </p>
          )}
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
              startListening((text) => handleReadbackInput(text, checkResults))
            }
            style={{ width: 90, height: 90, fontSize: 36 }}
          >
            🎤
          </button>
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
                setPendingItems([...INSPECTION_ITEMS]);
                setCheckResults([]);
                setStage('inspection');
                setTimeout(() => speak(t.askItem(t.inspectionItem[INSPECTION_ITEMS[0]]), t.code), 300);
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
