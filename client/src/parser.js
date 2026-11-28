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

const OK_WORDS = [
  'ok', 'okay', 'ओके', 'fine', 'good', 'all good',
  'theek', 'thik', 'theek hai', 'ठीक', 'ठीक है', 'सही', 'सब ठीक',
  'badhiya', 'बढ़िया', 'haan theek', 'sahi', 'achha', 'accha', 'अच्छा',
];

const NEGATION_PHRASES = [
  'theek nahi', 'thik nahi', 'sahi nahi', 'ok nahi', 'achha nahi', 'accha nahi',
  'ठीक नहीं', 'सही नहीं', 'अच्छा नहीं',
  'not ok', 'no ok', 'not okay', 'no okay', 'not good', 'not fine',
];

const PROBLEM_WORDS = [
  'kam', 'weak', 'leak', 'kharab', 'noise', 'awaaz', 'loose',
  'toot', 'broken', 'fail', 'crack', 'warning', 'critical',
  'कम', 'कमजोर', 'कमज़ोर', 'लीक', 'खराब', 'आवाज', 'आवाज़', 'टूटा',
  'चेतावनी', 'गंभीर',
];

const CRITICAL_EXPLICIT_WORDS = ['critical', 'गंभीर'];
const LEAK_WORDS = ['leak', 'लीक'];
const VALID_STATUSES = new Set(['OK', 'Warning', 'Critical']);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Match a keyword with word boundaries so "ok" never matches inside "broken". */
function containsKeyword(text, keyword) {
  const escaped = escapeRegex(keyword);
  if (/^[\x00-\x7F]+$/.test(keyword)) {
    return new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, 'i').test(text);
  }
  return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$|[.,!?।])`).test(text);
}

/** Collapse consecutive repeated words/phrases (e.g. "ok ok ok" -> "ok"). */
export function collapseRepeatedWords(text) {
  if (!text || typeof text !== 'string') return '';
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '';

  /* Collapse consecutive identical single words (case-insensitive) */
  const deduped = [];
  for (const tok of tokens) {
    if (deduped.length === 0 || deduped[deduped.length - 1].toLowerCase() !== tok.toLowerCase()) {
      deduped.push(tok);
    }
  }

  /* Collapse consecutive identical 2-word phrases (e.g. "theek hai theek hai") */
  const result = [];
  let i = 0;
  while (i < deduped.length) {
    result.push(deduped[i]);
    if (
      i + 3 < deduped.length &&
      deduped[i].toLowerCase() === deduped[i + 2].toLowerCase() &&
      deduped[i + 1].toLowerCase() === deduped[i + 3].toLowerCase()
    ) {
      result.push(deduped[i + 1]);
      i += 4;
      while (
        i + 1 < deduped.length &&
        deduped[i].toLowerCase() === result[result.length - 2].toLowerCase() &&
        deduped[i + 1].toLowerCase() === result[result.length - 1].toLowerCase()
      ) {
        i += 2;
      }
    } else {
      i += 1;
    }
  }

  return result.join(' ');
}

export function hasOkWord(text) {
  const cleaned = collapseRepeatedWords(text);
  return OK_WORDS.some((w) => containsKeyword(cleaned, w));
}

export function hasProblemOrNegation(text) {
  const cleaned = collapseRepeatedWords(text);
  return (
    NEGATION_PHRASES.some((p) => containsKeyword(cleaned, p)) ||
    PROBLEM_WORDS.some((w) => containsKeyword(cleaned, w))
  );
}

/** Classify severity for a single clause given the target item id. */
export function classifyClauseStatus(item, clauseText) {
  const cleaned = collapseRepeatedWords(clauseText);
  if (!hasProblemOrNegation(cleaned)) return 'OK';

  if (CRITICAL_EXPLICIT_WORDS.some((w) => containsKeyword(cleaned, w))) {
    return 'Critical';
  }
  const hasLeak = LEAK_WORDS.some((w) => containsKeyword(cleaned, w));
  const isCritical =
    item === 'brakes' ||
    item === 'boom_arm' ||
    (item === 'hydraulic_oil' && hasLeak);
  return isCritical ? 'Critical' : 'Warning';
}

/** Match a single inspection item name from Latin or Devanagari synonyms. */
export function matchInspectionItem(transcript) {
  if (!transcript || typeof transcript !== 'string') return null;
  const lower = transcript.toLowerCase().trim();
  for (const [item, patterns] of Object.entries(ITEM_PATTERNS)) {
    if (patterns.some((p) => lower.includes(p))) {
      return item;
    }
  }
  return null;
}

/**
 * Split a transcript into clauses and extract mentioned inspection items
 * with per-clause severity (OK, Warning, Critical).
 */
export function parseInspection(transcript) {
  const cleaned = collapseRepeatedWords(transcript);
  if (!cleaned) return [];

  const clauses = cleaned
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
 * Safety-first single-item parser:
 * 1. Evaluate the top alternative first. If it has a problem/negation, return problem.
 *    If it has an OK word and no problem, return OK.
 * 2. Only if the top alternative has no valid match at all, check lower-ranked
 *    alternatives — and any problem/negation wins over an OK word.
 */
export function parseSingleItemAnswer(item, transcriptOrAlternatives) {
  const candidates = Array.isArray(transcriptOrAlternatives)
    ? transcriptOrAlternatives
        .map((a) => collapseRepeatedWords(typeof a === 'string' ? a : a?.transcript || ''))
        .filter(Boolean)
    : [collapseRepeatedWords(transcriptOrAlternatives)].filter(Boolean);

  if (candidates.length === 0) return null;

  /* Top-ranked alternative takes precedence when valid */
  const top = candidates[0];
  if (hasProblemOrNegation(top)) {
    return { item, phrase: top, status: classifyClauseStatus(item, top), note: '' };
  }
  if (hasOkWord(top)) {
    return { item, phrase: top, status: 'OK', note: '' };
  }

  /* Top alternative had no match: check lower alternatives, problem-first */
  const rest = candidates.slice(1);
  for (const alt of rest) {
    if (hasProblemOrNegation(alt)) {
      return { item, phrase: alt, status: classifyClauseStatus(item, alt), note: '' };
    }
  }
  for (const alt of rest) {
    if (hasOkWord(alt)) {
      return { item, phrase: alt, status: 'OK', note: '' };
    }
  }

  return null;
}

/**
 * Try POST /api/parse; on any error, invalid JSON, or invalid schema,
 * silently fall back to local parseInspection(text) and notify onFallback.
 */
export async function parseWithBackendFallback(text, language, items, onFallback) {
  const safeText = typeof text === 'string' ? text.slice(0, 500) : '';
  try {
    const res = await fetch('/api/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: safeText, language, items }),
    });
    if (!res.ok) {
      onFallback?.(true);
      return parseInspection(safeText);
    }

    const data = await res.json();
    if (!data || data.error || !Array.isArray(data.results)) {
      onFallback?.(true);
      return parseInspection(safeText);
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
    if (!valid) {
      onFallback?.(true);
      return parseInspection(safeText);
    }

    onFallback?.(false);
    return data.results.map((r) => ({
      item: r.item,
      phrase: r.phrase,
      status: r.status,
      note: typeof r.note === 'string' ? r.note : '',
    }));
  } catch {
    onFallback?.(true);
    return parseInspection(safeText);
  }
}
