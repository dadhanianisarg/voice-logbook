import React, { useState, useCallback } from 'react';
import i18n from '../i18n.js';
import { FAULTS, PAST_INSPECTIONS, MACHINES } from '../seedData.js';

/* ---- Supervisor Dashboard component ---- */
export default function SupervisorDashboard({ lang }) {
  const t = i18n[lang];
  const [confirmReset, setConfirmReset] = useState(false);
  const [shiftSummary, setShiftSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [faults, setFaults] = useState(() => {
    /* Merge seeded faults with any saved in localStorage */
    const saved = JSON.parse(localStorage.getItem('vl_faults') || '[]');
    const merged = [...FAULTS];
    saved.forEach((sf) => {
      if (!merged.find((f) => f.id === sf.id)) merged.push(sf);
    });
    return merged;
  });

  /* Count stats */
  const totalMachines = MACHINES.length;

  const inspections = (() => {
    const saved = JSON.parse(localStorage.getItem('vl_inspections') || '[]');
    return [...PAST_INSPECTIONS, ...saved];
  })();

  const completedCount = inspections.length;
  const pendingCount = Math.max(0, totalMachines - completedCount);
  const openFaults = faults.filter((f) => f.status === 'Open').length;
  const criticalAlerts = faults.filter(
    (f) => f.severity === 'Critical' && f.status !== 'Resolved'
  ).length;

  /* Change fault status */
  const updateFaultStatus = useCallback((id, newStatus) => {
    setFaults((prev) => {
      const updated = prev.map((f) => (f.id === id ? { ...f, status: newStatus } : f));
      localStorage.setItem('vl_faults', JSON.stringify(updated));
      return updated;
    });
  }, []);

  /* Restore seeded demo data in localStorage */
  const handleResetDemoData = useCallback(() => {
    localStorage.setItem('vl_faults', JSON.stringify(FAULTS));
    localStorage.removeItem('vl_inspections');
    setFaults([...FAULTS]);
    setShiftSummary(null);
    setConfirmReset(false);
  }, []);

  /* Fetch shift summary from /api/shift-summary with rule-based fallback */
  const handleShiftSummary = useCallback(async () => {
    setSummaryLoading(true);
    const enriched = faults.map((f) => ({
      ...f,
      machineName: MACHINES.find((m) => m.id === f.machineId)?.name || f.machineId,
    }));

    const localFallback = () => {
      const active = enriched.filter((f) => f.status !== 'Resolved');
      const openCount = active.filter((f) => f.status === 'Open').length;
      const critCount = active.filter((f) => f.severity === 'Critical').length;
      const machineNames = [...new Set(active.map((f) => f.machineName).filter(Boolean))];
      const list = machineNames.length > 0 ? machineNames.join(', ') : 'monitored machines';
      return {
        summary: `${critCount} Critical and ${openCount} Open faults across ${list}. Prioritize Critical faults before clearing machines for operation.`,
        source: 'auto',
      };
    };

    try {
      const res = await fetch('/api/shift-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faults: enriched }),
      });
      if (!res.ok) {
        setShiftSummary(localFallback());
      } else {
        const data = await res.json();
        if (data && typeof data.summary === 'string') {
          setShiftSummary({ summary: data.summary, source: data.source || 'auto' });
        } else {
          setShiftSummary(localFallback());
        }
      }
    } catch {
      setShiftSummary(localFallback());
    } finally {
      setSummaryLoading(false);
    }
  }, [faults]);

  /* Format time for display */
  const fmtTime = (iso) => {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString(t.code, { hour: '2-digit', minute: '2-digit' }) +
        ' · ' +
        d.toLocaleDateString(t.code, { day: 'numeric', month: 'short' });
    } catch {
      return iso;
    }
  };

  /* Sort: Critical on top, then Warning, then OK; Open before others */
  const sortedFaults = [...faults].sort((a, b) => {
    const sevOrder = { Critical: 0, Warning: 1, OK: 2 };
    const statOrder = { Open: 0, Acknowledged: 1, 'Under Maintenance': 2, Resolved: 3 };
    if (statOrder[a.status] !== statOrder[b.status]) return statOrder[a.status] - statOrder[b.status];
    return (sevOrder[a.severity] || 2) - (sevOrder[b.severity] || 2);
  });

  return (
    <div className="dashboard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h2 className="dashboard__heading">{t.dashTitle}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="simulated-badge">{t.simulatedDemoData}</span>
          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 600,
                background: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border)',
                minHeight: 40,
              }}
            >
              {t.resetDemoData}
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 14, color: 'var(--warning)' }}>{t.resetDemoConfirm}</span>
              <button
                onClick={handleResetDemoData}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  fontSize: 14,
                  fontWeight: 700,
                  background: 'var(--critical)',
                  color: '#fff',
                  minHeight: 40,
                }}
              >
                {t.confirmReset}
              </button>
              <button
                onClick={() => setConfirmReset(false)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  fontSize: 14,
                  fontWeight: 600,
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border)',
                  minHeight: 40,
                }}
              >
                {t.cancel}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary stat cards */}
      <div className="stat-cards">
        <div className="stat-card">
          <div className="stat-card__value">{totalMachines}</div>
          <div className="stat-card__label">{t.machinesMonitored}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card__value">{completedCount}</div>
          <div className="stat-card__label">{t.completedInsp}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card__value">{pendingCount}</div>
          <div className="stat-card__label">{t.pendingInsp}</div>
        </div>
        <div className="stat-card stat-card--warning">
          <div className="stat-card__value">{openFaults}</div>
          <div className="stat-card__label">{t.openFaults}</div>
        </div>
        <div className="stat-card stat-card--critical">
          <div className="stat-card__value">{criticalAlerts}</div>
          <div className="stat-card__label">{t.criticalAlerts}</div>
        </div>
      </div>

      {/* Fault log table + Shift summary */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h3 style={{ fontSize: '20px', fontWeight: 700 }}>{t.faultLog}</h3>
        <button
          onClick={handleShiftSummary}
          disabled={summaryLoading}
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            fontSize: 16,
            fontWeight: 700,
            background: 'var(--accent)',
            color: 'var(--bg-dark)',
            minHeight: 44,
          }}
        >
          {t.shiftSummaryBtn}
        </button>
      </div>

      {shiftSummary && (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <strong>{t.shiftSummaryBtn}</strong>
            <span className="simulated-badge">
              {shiftSummary.source === 'ai' ? t.aiWrittenLabel : t.autoGeneratedLabel}
            </span>
          </div>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {shiftSummary.summary}
          </p>
        </div>
      )}

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table className="fault-table">
          <thead>
            <tr>
              <th>{t.machine}</th>
              <th>{t.operatorLabel}</th>
              <th>{t.issue}</th>
              <th>{t.summaryCol}</th>
              <th>{t.spokenWords}</th>
              <th>{t.severity}</th>
              <th>{t.time}</th>
              <th>{t.statusLabel}</th>
            </tr>
          </thead>
          <tbody>
            {sortedFaults.map((f) => (
              <tr key={f.id}>
                <td>{MACHINES.find((m) => m.id === f.machineId)?.name || f.machineId}</td>
                <td>{f.operator}</td>
                <td>{f.issue}</td>
                <td style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  {f.summary || `${f.issue} (${f.severity})`}
                </td>
                <td style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>"{f.phrase}"</td>
                <td>
                  <span
                    className={`badge badge--${f.severity === 'Critical' ? 'critical' : f.severity === 'Warning' ? 'warning' : 'ok'}`}
                  >
                    {t.statusText[f.severity] || f.severity}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtTime(f.time)}</td>
                <td>
                  <select
                    className="status-select"
                    value={f.status}
                    onChange={(e) => updateFaultStatus(f.id, e.target.value)}
                  >
                    <option value="Open">{t.open}</option>
                    <option value="Acknowledged">{t.acknowledged}</option>
                    <option value="Under Maintenance">{t.underMaintenance}</option>
                    <option value="Resolved">{t.resolved}</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
