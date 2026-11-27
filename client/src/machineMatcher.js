import { MACHINES } from './seedData.js';

const DEVANAGARI_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const NUMBER_WORDS = [
  ['one', '1'], ['ek', '1'], ['एक', '1'],
  ['two', '2'], ['do', '2'], ['दो', '2'],
  ['three', '3'], ['teen', '3'], ['तीन', '3'],
  ['four', '4'], ['char', '4'], ['chaar', '4'], ['चार', '4'],
  ['five', '5'], ['paanch', '5'], ['panch', '5'], ['पांच', '5'], ['पाँच', '5'],
  ['six', '6'], ['chhah', '6'], ['chhe', '6'], ['छह', '6'],
  ['seven', '7'], ['saat', '7'], ['सात', '7'],
  ['eight', '8'], ['aath', '8'], ['आठ', '8'],
  ['nine', '9'], ['nau', '9'], ['नौ', '9'],
  ['zero', '0'], ['shunya', '0'], ['शून्य', '0'],
];

const TYPE_WORDS = [
  ['क्रेन', 'crane'],
  ['जे सी बी', 'jcb'],
  ['जेसीबी', 'jcb'],
  ['ट्रक', 'truck'],
];

/** Normalize Latin/Devanagari machine names, digits, and number words. */
export function normalizeMachineTranscript(transcript) {
  if (!transcript || typeof transcript !== 'string') return '';

  let text = transcript.toLowerCase().trim();

  for (const [dev, ascii] of Object.entries(DEVANAGARI_DIGITS)) {
    text = text.replaceAll(dev, ascii);
  }

  for (const [src, target] of TYPE_WORDS) {
    text = text.replaceAll(src, ` ${target} `);
  }

  for (const [word, digit] of NUMBER_WORDS) {
    const isAscii = /^[a-z]+$/.test(word);
    if (isAscii) {
      text = text.replace(new RegExp(`\\b${word}\\b`, 'g'), ` ${digit} `);
    } else {
      text = text.replace(new RegExp(`(^|\\s)${word}(?=\\s|$)`, 'g'), `$1 ${digit} `);
    }
  }

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Match a spoken transcript to a seeded machine in MACHINES.
 * Matches type + number in any order (with or without spaces),
 * or type alone when that type has exactly one machine and no number was given.
 */
export function matchMachine(transcript) {
  const norm = normalizeMachineTranscript(transcript);
  if (!norm) return null;

  const digitsInText = norm.match(/\d+/g) || [];

  for (const m of MACHINES) {
    const type = m.type.toLowerCase();
    const numMatch = m.name.match(/\d+/);
    const num = numMatch ? numMatch[0] : '';

    if (norm.includes(type) && num && digitsInText.includes(num)) {
      return m;
    }
  }

  /* If no number was spoken, accept a unique machine type match */
  if (digitsInText.length === 0) {
    const typeMatches = MACHINES.filter((m) => norm.includes(m.type.toLowerCase()));
    if (typeMatches.length === 1) {
      return typeMatches[0];
    }
  }

  return null;
}
