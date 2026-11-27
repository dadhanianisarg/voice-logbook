import React, { useState, useEffect, useCallback, useRef } from 'react';
import i18n from './i18n.js';
import { MACHINES, INSPECTION_ITEMS, SERVICE_SCHEDULE } from './seedData.js';
import SupervisorDashboard from './components/SupervisorDashboard.jsx';
import './App.css';

/* ---- Keyword-based fallback parser ---- */
function keywordParse(text) {
  const lower = text.toLowerCase();
  const results = [];

  /* Synonyms and phonetic variants per inspection item */
  const itemPatterns = {
    brakes:           ['brake', 'brek', 'break', 'ब्रेक'],
    tyres:            ['tyre', 'tire', 'tayar', 'tayyar', 'टायर', 'पहिया'],
    hydraulic_oil:    ['hydraulic', 'hydro', 'हाइड्रोलिक'],
    engine_oil:       ['engine oil', 'engine', 'इंजन'],
    boom_arm:         ['boom', 'arm', 'बूम', 'आर्म'],
    lights:           ['light', 'headlight', 'लाइट'],
    horn:             ['horn', 'हॉर्न', 'हार्न'],
    safety_equipment: ['safety', 'belt', 'helmet', 'सेफ्टी', 'हेलमेट'],
  };

  /* Status keywords */
  const okWords = ['theek', 'thik', 'sahi', 'ok', 'good', 'fine', 'chal', 'baj', 'laga', 'badhiya', 'ठीक', 'सही'];
  const warnWords = ['kam', 'thoda', 'weak', 'low', 'loose', 'noise', 'awaaz', 'आवाज', 'कम', 'थोड़ा'];
  const critWords = ['leak', 'toot', 'kharab', 'broken', 'fail', 'nahi', 'crack', 'टूट', 'खराब', 'लीक'];

  /* Critical-by-default items */
  const criticalItems = new Set(['brakes', 'hydraulic_oil', 'boom_arm']);

  for (const [item, patterns] of Object.entries(itemPatterns)) {
    const matched = patterns.some((p) => lower.includes(p));
    if (!matched) continue;

    /* Determine status from nearby words */
    let status = 'OK';
    if (critWords.some((w) => lower.includes(w))) {
      status = 'Critical';
    } else if (warnWords.some((w) => lower.includes(w))) {
      status = criticalItems.has(item) ? 'Critical' : 'Warning';
    }

    results.push({ item, phrase: text, status, note: '' });
  }
  return results;
}

/* ---- Control-word detection ---- */
const CONTROL_WORDS = ['lift', 'stop', 'move', 'lower', 'swing', 'rotate', 'hoist', 'upar', 'neeche', 'ruko', 'chalo'];

function hasControlWord(text) {
  const lower = text.toLowerCase();
  return CONTROL_WORDS.some((w) => lower.split(/\s+/).includes(w));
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

/* ---- Main App ---- */
export default function App() {
  const [mode, setMode] = useState('operator');  // 'operator' | 'supervisor'
  const [lang, setLang] = useState('hi');         // 'hi' | 'ta' | 'te' | 'en'
  const t = i18n[lang];

  return (
    <div className="app">
      {/* Top bar */}
      <header className="topbar">
        <div className="topbar__title">
          <span className="icon">🎙️</span>
          {t.appTitle}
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
        <OperatorFlow lang={lang} t={t} />
      ) : (
        <SupervisorDashboard lang={lang} />
      )}
    </div>
  );
}

/* ---- Operator Flow ---- */
function OperatorFlow({ lang, t }) {
  /* Flow stages: idle → machine → inspection → readback → done */
  const [stage, setStage] = useState('idle');
  const [machine, setMachine] = useState(null);
  const [checkResults, setCheckResults] = useState([]);     // completed items
  const [pendingItems, setPendingItems] = useState([]);      // items still to ask
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [alertPreview, setAlertPreview] = useState(null);
  const [faultNote, setFaultNote] = useState(null);
  const recognitionRef = useRef(null);
  const failCountRef = useRef(0);
  const silenceTimerRef = useRef(null);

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

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);

    recognition.onresult = (event) => {
      const result = event.results[0][0].transcript;
      setTranscript(result);
      failCountRef.current = 0;
      clearTimeout(silenceTimerRef.current);
      onResult(result);
    };

    recognition.onerror = (event) => {
      setListening(false);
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
        speak(t.noVoice, t.code);
      }
    }, 8000);

    try {
      recognition.start();
    } catch {
      setDemoMode(true);
    }
  }, [lang, t]);

  /* Handle mic button in idle stage */
  const handleMicTap = useCallback(() => {
    if (stage === 'idle') {
      setStage('machine');
      speak(t.askMachine, t.code);
      setTimeout(() => {
        startListening((text) => handleMachineInput(text));
      }, 1500);
    }
  }, [stage, t, startListening]);

  /* Machine selection */
  const handleMachineInput = useCallback((text) => {
    const lower = text.toLowerCase();

    /* Check for control words */
    if (hasControlWord(text)) {
      speak(t.controlWordReply, t.code);
      return;
    }

    const found = MACHINES.find((m) =>
      m.aliases.some((a) => lower.includes(a)) || lower.includes(m.name.toLowerCase())
    );

    if (found) {
      setMachine(found);
      speak(t.machineConfirm(found.name), t.code);
      /* Start inspection after a short pause */
      setTimeout(() => {
        const items = [...INSPECTION_ITEMS];
        setPendingItems(items);
        setCheckResults([]);
        setStage('inspection');
        askNextItem(items, []);
      }, 2000);
    } else {
      speak(t.noMatchMachine, t.code);
    }
  }, [t, startListening]);

  /* Machine selection via button tap */
  const selectMachineByButton = useCallback((m) => {
    setMachine(m);
    speak(t.machineConfirm(m.name), t.code);
    setTimeout(() => {
      const items = [...INSPECTION_ITEMS];
      setPendingItems(items);
      setCheckResults([]);
      setStage('inspection');
      askNextItem(items, []);
    }, 2000);
  }, [t]);

  /* Ask the next inspection item */
  const askNextItem = useCallback((pending, results) => {
    if (pending.length === 0) {
      /* All items checked — go to readback */
      setStage('readback');
      doReadback(results);
      return;
    }
    const item = pending[0];
    const label = t.inspectionItem[item];
    const question = t.askItem(label);
    speak(question, t.code);

    setTimeout(() => {
      startListening((text) => {
        /* Check for control words */
        if (hasControlWord(text)) {
          speak(t.controlWordReply, t.code);
          return;
        }

        /* Parse the answer */
        const parsed = keywordParse(text);

        /* Determine which items the answer covers */
        const coveredKeys = parsed.map((p) => p.item);
        const newResults = [...results];
        let newPending = [...pending];

        if (parsed.length > 0) {
          /* Mark covered items */
          parsed.forEach((p) => {
            if (!newResults.find((r) => r.item === p.item)) {
              newResults.push(p);
            }
            newPending = newPending.filter((i) => i !== p.item);
          });
        } else {
          /* No item matched — assume answer is for the current item */
          const lower = text.toLowerCase();
          let status = 'OK';
          const critWords = ['leak', 'toot', 'kharab', 'broken', 'fail', 'crack'];
          const warnWords = ['kam', 'thoda', 'weak', 'low', 'noise', 'awaaz'];
          const criticalItems = new Set(['brakes', 'hydraulic_oil', 'boom_arm']);

          if (critWords.some((w) => lower.includes(w))) {
            status = 'Critical';
          } else if (warnWords.some((w) => lower.includes(w))) {
            status = criticalItems.has(item) ? 'Critical' : 'Warning';
          }

          newResults.push({ item, phrase: text, status, note: '' });
          newPending = newPending.filter((i) => i !== item);
        }

        setCheckResults(newResults);
        setPendingItems(newPending);
        askNextItem(newPending, newResults);
      });
    }, 1500);
  }, [t, startListening]);

  /* Read back summary */
  const doReadback = useCallback((results) => {
    const issues = results
      .filter((r) => r.status !== 'OK')
      .map((r) => `${t.inspectionItem[r.item]}: ${r.status}`)
      .join(', ');
    const summary = t.readback(issues);
    speak(summary, t.code);
  }, [t]);

  /* Confirm inspection */
  const confirmInspection = useCallback(() => {
    /* Save to localStorage */
    const record = {
      id: `insp-${Date.now()}`,
      machineId: machine?.id,
      operator: 'Current Operator',
      timestamp: new Date().toISOString(),
      items: checkResults,
    };
    const saved = JSON.parse(localStorage.getItem('vl_inspections') || '[]');
    saved.push(record);
    localStorage.setItem('vl_inspections', JSON.stringify(saved));

    /* Create fault entries for Warning and Critical items */
    const faults = JSON.parse(localStorage.getItem('vl_faults') || '[]');
    const issues = checkResults.filter((r) => r.status !== 'OK');

    issues.forEach((issue) => {
      faults.push({
        id: `fault-${Date.now()}-${issue.item}`,
        machineId: machine?.id,
        operator: 'Current Operator',
        issue: `${t.inspectionItem[issue.item]} — ${issue.status}`,
        phrase: issue.phrase,
        severity: issue.severity || issue.status,
        time: new Date().toISOString(),
        status: 'Open',
      });
    });
    localStorage.setItem('vl_faults', JSON.stringify(faults));

    /* Show alert preview for Warning/Critical */
    if (issues.length > 0) {
      const alertMsg = issues
        .map((i) => `${t.inspectionItem[i.item]}: ${i.status}`)
        .join('\n');
      setAlertPreview(alertMsg);
      speak(t.alertSent, t.code);

      /* For Critical items, also speak the safety warning */
      const hasCritical = issues.some((i) => i.status === 'Critical');
      if (hasCritical) {
        setTimeout(() => speak(t.criticalWarning, t.code), 2000);
      }
    }

    setStage('done');
  }, [machine, checkResults, t]);

  /* Reset to start over */
  const resetFlow = useCallback(() => {
    setStage('idle');
    setMachine(null);
    setCheckResults([]);
    setPendingItems([]);
    setTranscript('');
    setAlertPreview(null);
    setFaultNote(null);
  }, []);

  /* ---- Render ---- */
  return (
    <div className="main-content">
      {/* IDLE: Giant mic button */}
      {stage === 'idle' && (
        <div className="hero">
          <h1 className="hero__heading">{t.tapToStart}</h1>
          <p className="hero__sub">{t.orSay}</p>
          <button
            className={`mic-btn ${listening ? 'mic-btn--listening' : ''}`}
            onClick={handleMicTap}
            aria-label="Start shift"
          >
            🎤
          </button>
        </div>
      )}

      {/* MACHINE: Ask for machine number */}
      {stage === 'machine' && (
        <div className="hero">
          <h1 className="hero__heading">{t.askMachine}</h1>
          {transcript && (
            <p style={{ color: 'var(--accent)', fontSize: 20 }}>
              "{transcript}"
            </p>
          )}
          {/* Large button fallback */}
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
                onClick={() => selectMachineByButton(m)}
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
        </div>
      )}

      {/* INSPECTION: Ask items one by one */}
      {stage === 'inspection' && (
        <div className="hero">
          {pendingItems.length > 0 && (
            <>
              <h1 className="hero__heading">
                {t.askItem(t.inspectionItem[pendingItems[0]])}
              </h1>
              <p className="hero__sub" style={{ fontSize: 16 }}>
                {checkResults.length} / {INSPECTION_ITEMS.length} done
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
              startListening((text) => {
                if (hasControlWord(text)) {
                  speak(t.controlWordReply, t.code);
                  return;
                }
                const parsed = keywordParse(text);
                const newResults = [...checkResults];
                let newPending = [...pendingItems];

                if (parsed.length > 0) {
                  parsed.forEach((p) => {
                    if (!newResults.find((r) => r.item === p.item)) newResults.push(p);
                    newPending = newPending.filter((i) => i !== p.item);
                  });
                } else {
                  const item = pendingItems[0];
                  const lower = text.toLowerCase();
                  let status = 'OK';
                  const critW = ['leak', 'toot', 'kharab', 'broken', 'fail', 'crack'];
                  const warnW = ['kam', 'thoda', 'weak', 'low', 'noise', 'awaaz'];
                  const critItems = new Set(['brakes', 'hydraulic_oil', 'boom_arm']);
                  if (critW.some((w) => lower.includes(w))) status = 'Critical';
                  else if (warnW.some((w) => lower.includes(w))) status = critItems.has(item) ? 'Critical' : 'Warning';
                  newResults.push({ item, phrase: text, status, note: '' });
                  newPending = newPending.filter((i) => i !== item);
                }

                setCheckResults(newResults);
                setPendingItems(newPending);
                if (newPending.length === 0) {
                  setStage('readback');
                  setTimeout(() => {
                    const issues = newResults
                      .filter((r) => r.status !== 'OK')
                      .map((r) => `${t.inspectionItem[r.item]}: ${r.status}`)
                      .join(', ');
                    speak(t.readback(issues), t.code);
                  }, 500);
                } else {
                  const nextLabel = t.inspectionItem[newPending[0]];
                  setTimeout(() => speak(t.askItem(nextLabel), t.code), 500);
                }
              })
            }
            style={{ width: 100, height: 100, fontSize: 40 }}
          >
            🎤
          </button>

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
                      { item, phrase: `[${s} — tapped]`, status: s, note: '' },
                    ];
                    const newPending = pendingItems.filter((i) => i !== item);
                    setCheckResults(newResults);
                    setPendingItems(newPending);
                    if (newPending.length === 0) {
                      setStage('readback');
                      setTimeout(() => {
                        const issues = newResults
                          .filter((r) => r.status !== 'OK')
                          .map((r) => `${t.inspectionItem[r.item]}: ${r.status}`)
                          .join(', ');
                        speak(t.readback(issues), t.code);
                      }, 500);
                    } else {
                      setTimeout(() => speak(t.askItem(t.inspectionItem[newPending[0]]), t.code), 300);
                    }
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* READBACK: Show checklist and ask for confirmation */}
      {stage === 'readback' && (
        <div className="hero" style={{ maxWidth: 520, gap: 16 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700 }}>
            {machine?.name} — Inspection Summary
          </h2>
          {/* Checklist */}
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
                  {r.status}
                </span>
              </div>
            ))}
          </div>
          {/* Confirmation buttons */}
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
              onClick={confirmInspection}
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
        </div>
      )}

      {/* DONE: Submission complete */}
      {stage === 'done' && (
        <div className="hero" style={{ gap: 16 }}>
          <h1 className="hero__heading" style={{ color: 'var(--ok)' }}>
            ✓ Inspection Saved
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
            New Inspection
          </button>
        </div>
      )}
    </div>
  );
}
