import { describe, it, expect } from 'vitest';
import { decideSpeechAction } from './speechDecision.js';
import { hasOkWord, hasProblemOrNegation, collapseRepeatedWords } from './parser.js';

describe('decideSpeechAction', () => {
  it('accepts "brakes are ok" with confidence 0 and advances past brakes', () => {
    const decision = decideSpeechAction({
      stage: 'inspection',
      alternatives: [
        { transcript: 'brakes are ok', confidence: 0 },
        { transcript: 'brakes aarogyam', confidence: 0 },
        { transcript: 'brakes Arrow', confidence: 0 },
      ],
      pendingItems: ['brakes', 'tyres', 'hydraulic_oil'],
      currentResults: [],
    });

    expect(decision.accepted).toBe(true);
    expect(decision.results).toEqual([
      { item: 'brakes', phrase: 'brakes are ok', status: 'OK', note: '' },
    ]);
    expect(decision.pendingItems).toEqual(['tyres', 'hydraulic_oil']);
    expect(decision.nextStage).toBe('inspection');
  });

  it('accepts ["crane 2"] with confidence 0 at machine step and selects Crane 2', () => {
    const decision = decideSpeechAction({
      stage: 'machine',
      alternatives: [{ transcript: 'crane 2', confidence: 0 }],
    });

    expect(decision.accepted).toBe(true);
    expect(decision.machine?.id).toBe('crane-2');
    expect(decision.machine?.name).toBe('Crane 2');
    expect(decision.nextStage).toBe('inspection');
  });

  it('rejects empty transcripts cleanly', () => {
    const decision = decideSpeechAction({
      stage: 'machine',
      alternatives: [{ transcript: '   ', confidence: 0 }],
    });

    expect(decision.accepted).toBe(false);
  });

  it('handles sequential steps without leaking previous OK state into later problems', () => {
    // Step 1: "ok ok" on hydraulic_oil -> OK
    const s1 = decideSpeechAction({
      stage: 'inspection',
      alternatives: [{ transcript: 'ok ok', confidence: 0 }],
      pendingItems: ['hydraulic_oil', 'brakes', 'tyres', 'lights'],
      currentResults: [],
    });
    expect(s1.accepted).toBe(true);
    expect(s1.results[0]).toMatchObject({ item: 'hydraulic_oil', status: 'OK' });

    // Step 2: "brake kharab hai" -> Critical
    const s2 = decideSpeechAction({
      stage: 'inspection',
      alternatives: [{ transcript: 'brake kharab hai', confidence: 0 }],
      pendingItems: s1.pendingItems,
      currentResults: s1.results,
    });
    expect(s2.accepted).toBe(true);
    expect(s2.results[1]).toMatchObject({ item: 'brakes', status: 'Critical' });

    // Step 3: "tyre pressure kam hai" -> Warning
    const s3 = decideSpeechAction({
      stage: 'inspection',
      alternatives: [{ transcript: 'tyre pressure kam hai', confidence: 0 }],
      pendingItems: s2.pendingItems,
      currentResults: s2.results,
    });
    expect(s3.accepted).toBe(true);
    expect(s3.results[2]).toMatchObject({ item: 'tyres', status: 'Warning' });

    // Step 4: "all good" on lights -> OK
    const s4 = decideSpeechAction({
      stage: 'inspection',
      alternatives: [{ transcript: 'all good', confidence: 0 }],
      pendingItems: s3.pendingItems,
      currentResults: s3.results,
    });
    expect(s4.accepted).toBe(true);
    expect(s4.results[3]).toMatchObject({ item: 'lights', status: 'OK' });
    expect(s4.nextStage).toBe('readback');
  });

  it('keeps Critical when top alternative is ["brake weak", "brake ok", "brake week"]', () => {
    const decision = decideSpeechAction({
      stage: 'inspection',
      alternatives: ['brake weak', 'brake ok', 'brake week'],
      pendingItems: ['brakes', 'tyres'],
      currentResults: [],
    });

    expect(decision.accepted).toBe(true);
    expect(decision.results[0]).toMatchObject({ item: 'brakes', status: 'Critical' });
  });

  it('uses top alternative when valid: ["ok", "not ok"] gives OK', () => {
    const decision = decideSpeechAction({
      stage: 'inspection',
      alternatives: ['ok', 'not ok'],
      pendingItems: ['lights'],
      currentResults: [],
    });

    expect(decision.accepted).toBe(true);
    expect(decision.results[0]).toMatchObject({ item: 'lights', status: 'OK' });
  });

  it('never matches "ok" inside "broken" and treats negations as problems', () => {
    expect(hasOkWord('broken')).toBe(false);
    expect(hasProblemOrNegation('broken')).toBe(true);
    expect(hasProblemOrNegation('no ok')).toBe(true);
    expect(hasProblemOrNegation('not ok')).toBe(true);
    expect(hasProblemOrNegation('theek nahi')).toBe(true);
    expect(hasProblemOrNegation('ठीक नहीं')).toBe(true);
    expect(collapseRepeatedWords('ok ok kharab')).toBe('ok kharab');
  });

  it('transitions READBACK -> CORRECT_PICK -> CORRECT_STATUS -> READBACK', () => {
    const initialResults = [
      { item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' },
      { item: 'tyres', phrase: 'tyre ok', status: 'OK', note: '' },
    ];

    // 1. User says "nahi" in READBACK -> CORRECT_PICK
    const d1 = decideSpeechAction({
      stage: 'readback',
      alternatives: ['nahi'],
      currentResults: initialResults,
    });
    expect(d1.accepted).toBe(true);
    expect(d1.nextStage).toBe('correct_pick');

    // 2. User says "टायर" in CORRECT_PICK -> CORRECT_STATUS for tyres
    const d2 = decideSpeechAction({
      stage: 'correct_pick',
      alternatives: ['टायर'],
      currentResults: initialResults,
    });
    expect(d2.accepted).toBe(true);
    expect(d2.item).toBe('tyres');
    expect(d2.nextStage).toBe('correct_status');

    // 3. User says "warning" in CORRECT_STATUS -> READBACK with ONLY tyres updated
    const d3 = decideSpeechAction({
      stage: 'correct_status',
      alternatives: ['warning'],
      correctingItem: d2.item,
      currentResults: initialResults,
    });
    expect(d3.accepted).toBe(true);
    expect(d3.nextStage).toBe('readback');
    expect(d3.results).toEqual([
      { item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' },
      { item: 'tyres', phrase: 'warning', status: 'Warning', note: '' },
    ]);
  });

  it('rejects unmatched item in CORRECT_PICK and unclear status in CORRECT_STATUS', () => {
    const pickMiss = decideSpeechAction({
      stage: 'correct_pick',
      alternatives: ['hello world'],
    });
    expect(pickMiss.accepted).toBe(false);

    const statusUnclear = decideSpeechAction({
      stage: 'correct_status',
      alternatives: ['hmm'],
      correctingItem: 'brakes',
      currentResults: [{ item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' }],
    });
    expect(statusUnclear.accepted).toBe(false);
  });

  it('supports READBACK voice shortcuts like "nahi, brake theek hai" and "no, brake is critical"', () => {
    const current = [
      { item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' },
      { item: 'tyres', phrase: 'tyre ok', status: 'OK', note: '' },
    ];

    const toOk = decideSpeechAction({
      stage: 'readback',
      alternatives: ['nahi, brake theek hai'],
      currentResults: current,
    });
    expect(toOk.accepted).toBe(true);
    expect(toOk.nextStage).toBe('readback');
    expect(toOk.results[0].status).toBe('OK');
    expect(toOk.results[1].status).toBe('OK');

    const toCrit = decideSpeechAction({
      stage: 'readback',
      alternatives: ['no, brake is critical'],
      currentResults: [{ item: 'brakes', phrase: 'brake ok', status: 'OK', note: '' }],
    });
    expect(toCrit.accepted).toBe(true);
    expect(toCrit.nextStage).toBe('readback');
    expect(toCrit.results[0].status).toBe('Critical');
  });
});
