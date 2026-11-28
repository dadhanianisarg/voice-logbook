import { matchMachine } from './machineMatcher.js';
import {
  parseInspection,
  parseSingleItemAnswer,
  matchInspectionItem,
  hasProblemOrNegation,
} from './parser.js';

const DEFAULT_CONTROL_WORDS = [
  'lift', 'stop', 'move', 'lower', 'swing', 'rotate',
  'hoist', 'upar', 'neeche', 'ruko', 'chalo',
];

const DEFAULT_CONFIRM_WORDS = ['haan', 'ha', 'yes', 'sahi', 'confirm', 'हाँ', 'हां', 'सही'];
const DEFAULT_DENY_WORDS = ['nahi', 'नहीं', 'no'];

/**
 * Safety-first pure decision function for a speech recognition result.
 * Confidence of 0 or missing is treated as "unknown" and never causes rejection.
 */
export function decideSpeechAction({
  stage,
  alternatives = [],
  pendingItems = [],
  currentResults = [],
  correctingItem = null,
  backendParsed = [],
  controlWords = DEFAULT_CONTROL_WORDS,
  confirmWords = DEFAULT_CONFIRM_WORDS,
  denyWords = DEFAULT_DENY_WORDS,
}) {
  const alts = alternatives
    .map((a) =>
      typeof a === 'string'
        ? { transcript: a.trim(), confidence: 0 }
        : { transcript: (a?.transcript || '').trim(), confidence: a?.confidence ?? 0 }
    )
    .filter((a) => a.transcript.length > 0);

  if (alts.length === 0) {
    return { accepted: false, reason: 'empty transcript', rule: 'empty-check' };
  }

  const hasCtrl = alts.some((a) => {
    const words = a.transcript.toLowerCase().split(/\s+/);
    return controlWords.some((w) => words.includes(w));
  });
  if (hasCtrl) {
    return {
      accepted: false,
      reason: 'control word detected',
      rule: 'control-word-guard',
      isControlWord: true,
    };
  }

  if (stage === 'machine') {
    for (const alt of alts) {
      const machine = matchMachine(alt.transcript);
      if (machine) {
        return {
          accepted: true,
          reason: `matched machine ${machine.name} from "${alt.transcript}"`,
          rule: 'machine-match',
          machine,
          matchedTranscript: alt.transcript,
          nextStage: 'inspection',
        };
      }
    }
    return { accepted: false, reason: 'no alternative matched a machine', rule: 'machine-no-match' };
  }

  if (stage === 'inspection') {
    let parsed = Array.isArray(backendParsed) && backendParsed.length > 0 ? backendParsed : [];
    let matchedTranscript = alts[0].transcript;
    let rule = parsed.length > 0 ? 'backend-parse' : '';

    if (parsed.length === 0) {
      const topParsed = parseInspection(alts[0].transcript);
      if (topParsed.length > 0) {
        parsed = topParsed;
        matchedTranscript = alts[0].transcript;
        rule = 'top-alt-item-parse';
      } else if (!hasProblemOrNegation(alts[0].transcript)) {
        /* Top alternative had no item match and no problem: check lower alternatives, problem-first */
        const lowerParsed = alts
          .slice(1)
          .map((a) => ({ transcript: a.transcript, parsed: parseInspection(a.transcript) }))
          .filter((x) => x.parsed.length > 0);

        const problemFirst = lowerParsed.find((x) =>
          x.parsed.some((p) => p.status !== 'OK')
        );
        const chosen = problemFirst || lowerParsed[0];
        if (chosen) {
          parsed = chosen.parsed;
          matchedTranscript = chosen.transcript;
          rule = problemFirst ? 'lower-alt-problem-item-parse' : 'lower-alt-item-parse';
        }
      }
    }

    const nextResults = [...currentResults];
    let nextPending = [...pendingItems];

    if (parsed.length > 0) {
      parsed.forEach((p) => {
        if (!nextResults.find((r) => r.item === p.item)) {
          nextResults.push(p);
        }
        nextPending = nextPending.filter((i) => i !== p.item);
      });
      return {
        accepted: true,
        reason: `matched item(s) [${parsed.map((p) => p.item).join(', ')}]`,
        rule,
        matchedTranscript,
        results: nextResults,
        pendingItems: nextPending,
        nextStage: nextPending.length === 0 ? 'readback' : 'inspection',
      };
    }

    if (pendingItems.length > 0) {
      const item = pendingItems[0];
      const single = parseSingleItemAnswer(item, alts);
      if (single) {
        nextResults.push(single);
        nextPending = nextPending.filter((i) => i !== item);
        return {
          accepted: true,
          reason: `single-item answer for ${item} -> ${single.status}`,
          rule: 'single-item-safety-first',
          matchedTranscript: single.phrase,
          results: nextResults,
          pendingItems: nextPending,
          nextStage: nextPending.length === 0 ? 'readback' : 'inspection',
        };
      }
      return {
        accepted: false,
        reason: `no valid OK or problem word for ${item}`,
        rule: 'single-item-no-match',
      };
    }

    return { accepted: false, reason: 'no pending item to match', rule: 'no-pending-item' };
  }

  if (stage === 'readback') {
    for (const alt of alts) {
      const words = alt.transcript.toLowerCase().split(/[\s,]+/);
      if (denyWords.some((w) => words.includes(w))) {
        const parsed = parseInspection(alt.transcript);
        if (parsed.length > 0) {
          const updated = currentResults.map((r) => {
            const match = parsed.find((p) => p.item === r.item);
            return match ? { ...r, status: match.status, phrase: match.phrase } : r;
          });
          return {
            accepted: true,
            action: 'update',
            reason: `readback correction from "${alt.transcript}"`,
            rule: 'readback-correction',
            matchedTranscript: alt.transcript,
            results: updated,
            nextStage: 'readback',
          };
        }
        return {
          accepted: true,
          action: 'pick_item',
          reason: 'deny without item name -> CORRECT_PICK',
          rule: 'readback-deny-to-correct-pick',
          matchedTranscript: alt.transcript,
          nextStage: 'correct_pick',
        };
      }

      if (confirmWords.some((w) => words.includes(w))) {
        return {
          accepted: true,
          action: 'confirm',
          reason: `confirmed via "${alt.transcript}"`,
          rule: 'readback-confirm',
          matchedTranscript: alt.transcript,
          nextStage: 'done',
        };
      }
    }
    return { accepted: false, reason: 'no confirmation or correction matched', rule: 'readback-no-match' };
  }

  if (stage === 'correct_pick') {
    for (const alt of alts) {
      const item = matchInspectionItem(alt.transcript);
      if (item) {
        return {
          accepted: true,
          action: 'select_item',
          item,
          reason: `picked item ${item} from "${alt.transcript}"`,
          rule: 'correct-pick-match',
          matchedTranscript: alt.transcript,
          nextStage: 'correct_status',
        };
      }
    }
    return {
      accepted: false,
      reason: 'no inspection item matched',
      rule: 'correct-pick-no-match',
    };
  }

  if (stage === 'correct_status') {
    if (!correctingItem) {
      return { accepted: false, reason: 'no correctingItem set', rule: 'correct-status-no-item' };
    }
    const single = parseSingleItemAnswer(correctingItem, alts);
    if (!single) {
      return {
        accepted: false,
        reason: `unclear status for ${correctingItem}`,
        rule: 'correct-status-unclear',
      };
    }
    const updated = currentResults.map((r) =>
      r.item === correctingItem
        ? { ...r, status: single.status, phrase: single.phrase }
        : r
    );
    return {
      accepted: true,
      action: 'update_status',
      item: correctingItem,
      status: single.status,
      reason: `updated ${correctingItem} -> ${single.status}`,
      rule: 'correct-status-update',
      matchedTranscript: single.phrase,
      results: updated,
      nextStage: 'readback',
    };
  }

  return { accepted: false, reason: `ignored in stage ${stage}`, rule: 'stage-ignored' };
}
