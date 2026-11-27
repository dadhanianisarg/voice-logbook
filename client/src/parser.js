/* Keyword-based inspection transcript parser (Hindi/Hinglish/English) */

const ITEM_PATTERNS = {
  brakes:           ['brake', 'brek', 'break', 'ब्रेक'],
  tyres:            ['tyre', 'tire', 'tayar', 'tayyar', 'टायर', 'पहिया'],
  hydraulic_oil:    ['hydraulic', 'hydro', 'हाइड्रोलिक'],
  engine_oil:       ['engine oil', 'engine', 'इंजन'],
  boom_arm:         ['boom', 'arm', 'बूम', 'आर्म'],
  lights:           ['light', 'headlight', 'batti', 'लाइट', 'बत्ती'],
  horn:             ['horn', 'हॉर्न', 'हार्न'],
  safety_equipment: ['safety', 'helmet', 'seatbelt', 'seat belt', 'belt', 'सेफ्टी', 'हेलमेट', 'बेल्ट'],
};

const NEGATION_PHRASES = [
  'theek nahi', 'thik nahi', 'sahi nahi', 'ok nahi', 'achha nahi', 'accha nahi',
  'ठीक नहीं', 'सही नहीं', 'अच्छा नहीं',
  'not ok', 'not good', 'not fine',
];

const PROBLEM_WORDS = [
  'kam', 'weak', 'leak', 'kharab', 'noise', 'awaaz', 'loose',
  'toot', 'broken', 'fail', 'crack',
  'कम', 'कमजोर', 'कमज़ोर', 'लीक', 'खराब', 'आवाज', 'आवाज़', 'टूटा',
];

const LEAK_WORDS = ['leak', 'लीक'];
const VALID_STATUSES = new Set(['OK', 'Warning', 'Critical']);

/** Classify severity for a single clause given the target item id. */
export function classifyClauseStatus(item, clauseText) {
  const lower = clauseText.toLowerCase();
  const isNegated = NEGATION_PHRASES.some((p) => lower.includes(p));
  const hasProblem = isNegated || PROBLEM_WORDS.some((w) => lower.includes(w));
  if (!hasProblem) return 'OK';

  const hasLeak = LEAK_WORDS.some((w) => lower.includes(w));
  const isCritical =
    item === 'brakes' ||
    item === 'boom_arm' ||
    (item === 'hydraulic_oil' && hasLeak);
  return isCritical ? 'Critical' : 'Warning';
}

/**
 * Split a transcript into clauses and extract mentioned inspection items
 * with per-clause severity (OK, Warning, Critical).
 */
export function parseInspection(transcript) {
  if (!transcript || !transcript.trim()) return [];

  const clauses = transcript
    .split(/\s*,\s*|\s+(?:aur|and|but|lekin|par|और|लेकिन)\s+/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const byItem = new Map();

  for (const clause of clauses) {
    const lower = clause.toLowerCase();
    for (const [item, patterns] of Object.entries(ITEM_PATTERNS)) {
      if (!patterns.some((p) => lower.includes(p))) continue;
      const status = classifyClauseStatus(item, clause);
      byItem.set(item, { item, phrase: clause, status, note: '' });
    }
  }

  return Array.from(byItem.values());
}

/**
 * Try POST /api/parse; on any error, invalid JSON, or invalid schema,
 * silently fall back to local parseInspection(text).
 */
export async function parseWithBackendFallback(text, language, items) {
  try {
    const res = await fetch('/api/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language, items }),
    });
    if (!res.ok) return parseInspection(text);

    const data = await res.json();
    if (!data || data.error || !Array.isArray(data.results)) {
      return parseInspection(text);
    }

    const allowed = new Set(items || Object.keys(ITEM_PATTERNS));
    const valid = data.results.every(
      (r) =>
        r &&
        typeof r === 'object' &&
        allowed.has(r.item) &&
        VALID_STATUSES.has(r.status) &&
        typeof r.phrase === 'string'
    );
    if (!valid) return parseInspection(text);

    return data.results.map((r) => ({
      item: r.item,
      phrase: r.phrase,
      status: r.status,
      note: typeof r.note === 'string' ? r.note : '',
    }));
  } catch {
    return parseInspection(text);
  }
}
