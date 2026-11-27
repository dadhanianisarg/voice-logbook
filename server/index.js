import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;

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

/* Validate and normalize LLM output against [{ item, phrase, status, note }] */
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

/* JSON body parsing */
app.use(express.json());

/* ---- API: Parse inspection text with LLM or return "key not set" ---- */
app.post('/api/parse', async (req, res) => {
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL || 'gemini-2.0-flash';

  /* If no API key, return a clear error so the frontend falls back to keyword matching */
  if (!apiKey) {
    return res.json({ error: 'key not set' });
  }

  const { text, language, lang, items } = req.body || {};
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'text is required' });
  }

  const targetLang = language || lang || 'Hindi';
  const itemList = Array.isArray(items) && items.length > 0
    ? items.join(', ')
    : Array.from(VALID_ITEMS).join(', ');

  /* Build LLM prompt for structured extraction */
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

  try {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          { role: 'user', parts: [{ text: `${systemPrompt}\n\nOperator said: "${text}"` }] },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      return res.json({ error: 'LLM request failed' });
    }

    const data = await response.json();
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!content) {
      return res.json({ error: 'Empty LLM response' });
    }

    const parsed = JSON.parse(content);
    const validated = validateResults(parsed, items);
    if (!validated) {
      return res.json({ error: 'Invalid LLM output schema' });
    }

    return res.json({ results: validated });
  } catch {
    return res.json({ error: 'Parse failed' });
  }
});

/* ---- Serve the built React frontend ---- */
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

/* SPA fallback: serve index.html for any non-API route */
app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

/* ---- Start ---- */
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Voice Logbook server listening on http://localhost:${PORT}`);
  if (!process.env.LLM_API_KEY) {
    console.log('  LLM_API_KEY not set — /api/parse will return { error: "key not set" }');
    console.log('  The app still works with keyword-based fallback parsing.');
  }
});
