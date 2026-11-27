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
    const isNegated = NEGATION_PHRASES.some((p) => lower.includes(p));
    const hasProblem = isNegated || PROBLEM_WORDS.some((w) => lower.includes(w));
    const hasLeak = LEAK_WORDS.some((w) => lower.includes(w));

    for (const [item, patterns] of Object.entries(ITEM_PATTERNS)) {
      if (!patterns.some((p) => lower.includes(p))) continue;

      let status = 'OK';
      if (hasProblem) {
        const isCritical =
          item === 'brakes' ||
          item === 'boom_arm' ||
          (item === 'hydraulic_oil' && hasLeak);
        status = isCritical ? 'Critical' : 'Warning';
      }

      byItem.set(item, { item, phrase: clause, status, note: '' });
    }
  }

  return Array.from(byItem.values());
}
