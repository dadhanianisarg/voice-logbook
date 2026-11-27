import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3000;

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

  const { text, lang } = req.body;
  if (!text) {
    return res.status(400).json({ error: 'text is required' });
  }

  /* Build LLM prompt for structured extraction */
  const systemPrompt = `You are a voice inspection parser for heavy-machine operators in India.
The operator speaks in ${lang || 'Hindi'} mixed with English words (Hinglish/Tanglish/Tenglish).
Extract inspection results from their speech.

Inspection items: brakes, tyres, hydraulic_oil, engine_oil, boom_arm, lights, horn, safety_equipment.

Status rules:
- "theek", "sahi", "ok", "good", "fine", "chal raha" → OK
- "kam", "thoda weak", "low", "loose", "noise" → Warning
- "leak", "toot", "kharab", "broken", "fail", "nahi chal raha" → Critical
- Brake, hydraulic leak, and boom/arm faults default to Critical unless clearly minor.

Handle phonetic variants: "brek"/"break" = brake, "tayar" = tyre, etc.

Return ONLY a JSON array of objects: [{ "item": "...", "phrase": "original words", "status": "OK|Warning|Critical", "note": "" }]
Only include items mentioned in the text.`;

  try {
    /* Call Gemini API */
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
      const errBody = await response.text();
      console.error('LLM API error:', response.status, errBody);
      return res.json({ error: 'LLM request failed', details: errBody });
    }

    const data = await response.json();
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!content) {
      return res.json({ error: 'Empty LLM response' });
    }

    /* Parse the JSON from the LLM response */
    const parsed = JSON.parse(content);
    return res.json({ results: parsed });
  } catch (err) {
    console.error('Parse error:', err.message);
    return res.json({ error: err.message });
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
