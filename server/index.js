import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;
const MAX_INPUT_LEN = 500;
const LLM_TIMEOUT_MS = 4000;

const VALID_ITEMS = new Set([
  'brakes',
  'tyres',
  'hydraulic_oil',
  'engine_oil',
  'boom_arm',
  'lights',
  'horn',
  'safety_equipment',
]);
const VALID_STATUSES = new Set(['OK', 'Warning', 'Critical']);

const ITEM_LABELS = {
  brakes: 'Brakes',
  tyres: 'Tyres',
  hydraulic_oil: 'Hydraulic Oil',
  engine_oil: 'Engine Oil',
  boom_arm: 'Boom / Arm',
  lights: 'Lights',
  horn: 'Horn',
  safety_equipment: 'Safety Equipment',
};

/* ---- Simple in-memory rate limiter (30 requests/minute per IP) ---- */
const rateBuckets = new Map();
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

function rateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateBuckets.get(ip);

  if (!entry || now - entry.windowStart >= RATE_WINDOW_MS) {
    rateBuckets.set(ip, { windowStart: now, count: 1 });
    return next();
  }

  if (entry.count >= RATE_LIMIT) {
    return res.status(429).json({ error: 'rate limit exceeded' });
  }

  entry.count += 1;
  return next();
}

/* ---- Call Gemini with a 4-second abort timeout; never log or expose apiKey ---- */
async function callGemini(prompt, { json = false } = {}) {
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || 'gemini-2.0-flash';
  if (!apiKey) return { error: 'key not set' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const generationConfig = { temperature: 0.1 };
    if (json) generationConfig.responseMimeType = 'application/json';

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });

    if (!response.ok) return { error: 'LLM request failed' };

    const data = await response.json();
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) return { error: 'Empty LLM response' };

    return { content };
  } catch (err) {
    return { error: err?.name === 'AbortError' ? 'LLM timeout' : 'LLM request failed' };
  } finally {
    clearTimeout(timer);
  }
}

/* ---- Validate and normalize LLM output against [{ item, phrase, status, note }] ---- */
function validateResults(raw, allowedItems) {
  if (!Array.isArray(raw)) return null;
  const allowed = Array.isArray(allowedItems) && allowedItems.length > 0
    ? new Set(allowedItems)
    : VALID_ITEMS;

  const cleaned = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return null;
    if (!allowed.has(entry.item)) return null;
    if (!VALID_STATUSES.has(entry.status)) return null;
    if (typeof entry.phrase !== 'string') return null;

    cleaned.push({
      item: entry.item,
      phrase: entry.phrase,
      status: entry.status,
      note: typeof entry.note === 'string' ? entry.note : '',
    });
  }
  return cleaned;
}

/* ---- Template fallback for single-fault summary ---- */
function buildTemplateFaultSummary({ item, status, phrase }) {
  const label = ITEM_LABELS[item] || item || 'Machine';
  const cleanPhrase = typeof phrase === 'string' ? phrase.trim().slice(0, 60) : '';
  const reason = status === 'Critical' ? 'safety-critical fault' : 'needs attention';
  return cleanPhrase
    ? `${label}: "${cleanPhrase}" — ${reason} (${status})`
    : `${label}: ${reason} (${status})`;
}

/* ---- Rule-based fallback for shift summary ---- */
function buildRuleShiftSummary(faults = []) {
  const active = faults.filter((f) => f.status !== 'Resolved');
  const openCount = active.filter((f) => f.status === 'Open').length;
  const criticalCount = active.filter((f) => f.severity === 'Critical').length;
  const machines = [...new Set(active.map((f) => f.machineName || f.machineId).filter(Boolean))];

  if (active.length === 0) {
    return '0 open faults and 0 critical alerts across all monitored machines.';
  }
  const machineList = machines.length > 0 ? machines.join(', ') : 'monitored machines';
  return `${criticalCount} Critical and ${openCount} Open faults across ${machineList}. Prioritize Critical faults before clearing machines for operation.`;
}

/* JSON body parsing */
app.use(express.json());

/* ---- API: Status (never exposes key) ---- */
app.get('/api/status', (_req, res) => {
  res.json({ aiEnabled: Boolean(process.env.LLM_API_KEY) });
});

/* ---- API: Parse inspection text with LLM or return { error } ---- */
app.post('/api/parse', rateLimit, async (req, res) => {
  if (!process.env.LLM_API_KEY) {
    return res.json({ error: 'key not set' });
  }

  const { text, language, lang, items } = req.body || {};
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'text is required' });
  }
  if (text.length > MAX_INPUT_LEN) {
    return res.status(400).json({ error: `text exceeds ${MAX_INPUT_LEN} characters` });
  }

  const targetLang = language || lang || 'Hindi';
  const itemList = Array.isArray(items) && items.length > 0
    ? items.join(', ')
    : Array.from(VALID_ITEMS).join(', ');

  const systemPrompt = `You are a voice inspection parser for heavy-machine operators in India.
The operator speaks in ${targetLang} mixed with English words (Hinglish/English/Hindi).
Extract inspection results from their speech.

Inspection items: ${itemList}.

Status rules:
- "theek", "sahi", "ok", "good", "fine", "achha" → OK
- "kam", "thoda weak", "low", "loose", "noise", "theek nahi", "sahi nahi" → Warning
- "leak", "toot", "kharab", "broken", "fail", "nahi chal raha" → Critical
- Brake problems, hydraulic leaks, and boom/arm problems are Critical; other problems are Warning.

Handle phonetic variants: "brek"/"break" = brake, "tayar" = tyre, etc.

Return ONLY a JSON array of objects: [{ "item": "...", "phrase": "original words", "status": "OK|Warning|Critical", "note": "" }]
Only include items mentioned in the text.`;

  const llmRes = await callGemini(`${systemPrompt}\n\nOperator said: "${text}"`, { json: true });
  if (llmRes.error) {
    return res.json({ error: llmRes.error });
  }

  try {
    const parsed = JSON.parse(llmRes.content);
    const validated = validateResults(parsed, items);
    if (!validated) {
      return res.json({ error: 'Invalid LLM output schema' });
    }
    return res.json({ results: validated });
  } catch {
    return res.json({ error: 'Invalid LLM JSON' });
  }
});

/* ---- API: Summarize a single fault in one English line ---- */
app.post('/api/summarize', rateLimit, async (req, res) => {
  const { item, status, phrase, language } = req.body || {};
  const safePhrase = typeof phrase === 'string' ? phrase.slice(0, MAX_INPUT_LEN) : '';
  const fallback = buildTemplateFaultSummary({ item, status, phrase: safePhrase });

  if (!process.env.LLM_API_KEY) {
    return res.json({ summary: fallback, source: 'template' });
  }

  const prompt = `Summarize this heavy-machine fault in ONE concise English line for a site supervisor, including a short reason for its severity (${status || 'Warning'}).
Item: ${ITEM_LABELS[item] || item}
Language: ${language || 'hi'}
Operator words: "${safePhrase}"`;

  const llmRes = await callGemini(prompt);
  if (llmRes.error) {
    return res.json({ summary: fallback, source: 'template' });
  }

  return res.json({
    summary: llmRes.content.replace(/\s+/g, ' ').trim(),
    source: 'ai',
  });
});

/* ---- API: Shift summary for supervisor ---- */
app.post('/api/shift-summary', rateLimit, async (req, res) => {
  const faults = Array.isArray(req.body?.faults) ? req.body.faults.slice(0, 50) : [];
  const fallback = buildRuleShiftSummary(faults);

  if (!process.env.LLM_API_KEY) {
    return res.json({ summary: fallback, source: 'auto' });
  }

  const compact = faults
    .map((f) => `${f.machineName || f.machineId}: ${f.issue} (${f.severity}, ${f.status})`)
    .join('; ')
    .slice(0, MAX_INPUT_LEN);

  const prompt = `Write one short paragraph (2-3 sentences) for a heavy-machine site supervisor summarizing these open faults and what to handle first:\n${compact}`;

  const llmRes = await callGemini(prompt);
  if (llmRes.error) {
    return res.json({ summary: fallback, source: 'auto' });
  }

  return res.json({
    summary: llmRes.content.replace(/\s+/g, ' ').trim(),
    source: 'ai',
  });
});

/* ---- Serve the built React frontend ---- */
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

/* SPA fallback: serve index.html for any non-API route */
app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

/* ---- Start (skip listen when running on Vercel serverless) ---- */
if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Voice Logbook server listening on http://localhost:${PORT}`);
    if (!process.env.LLM_API_KEY) {
      console.log('AI mode: off (LLM_API_KEY not set — using keyword mode)');
    }
  });
}

export default app;
