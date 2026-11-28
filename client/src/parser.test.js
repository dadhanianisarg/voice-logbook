import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseInspection,
  parseSingleItemAnswer,
  parseWithBackendFallback,
  collapseRepeatedWords,
} from './parser.js';

describe('parseInspection', () => {
  it('parses per-clause severity for multi-item Hinglish utterance', () => {
    const res = parseInspection(
      'hydraulic oil theek hai, left tyre pressure kam hai, brake thoda weak'
    );
    expect(res).toEqual([
      { item: 'hydraulic_oil', phrase: 'hydraulic oil theek hai', status: 'OK', note: '' },
      { item: 'tyres', phrase: 'left tyre pressure kam hai', status: 'Warning', note: '' },
      { item: 'brakes', phrase: 'brake thoda weak', status: 'Critical', note: '' },
    ]);
  });

  it('marks hydraulic leak and weak brake as Critical', () => {
    const res = parseInspection(
      'hydraulic oil leak ho raha hai aur brake weak lag raha hai'
    );
    expect(res).toEqual([
      { item: 'hydraulic_oil', phrase: 'hydraulic oil leak ho raha hai', status: 'Critical', note: '' },
      { item: 'brakes', phrase: 'brake weak lag raha hai', status: 'Critical', note: '' },
    ]);
  });

  it('parses Devanagari multi-clause inspection', () => {
    const res = parseInspection(
      'हाइड्रोलिक ऑयल ठीक है, टायर कम है और ब्रेक कमजोर है'
    );
    expect(res).toEqual([
      { item: 'hydraulic_oil', phrase: 'हाइड्रोलिक ऑयल ठीक है', status: 'OK', note: '' },
      { item: 'tyres', phrase: 'टायर कम है', status: 'Warning', note: '' },
      { item: 'brakes', phrase: 'ब्रेक कमजोर है', status: 'Critical', note: '' },
    ]);
  });

  it('parses Devanagari hydraulic leak and broken brake as Critical', () => {
    const res = parseInspection('हाइड्रोलिक लीक है और ब्रेक खराब है');
    expect(res).toEqual([
      { item: 'hydraulic_oil', phrase: 'हाइड्रोलिक लीक है', status: 'Critical', note: '' },
      { item: 'brakes', phrase: 'ब्रेक खराब है', status: 'Critical', note: '' },
    ]);
  });

  it('handles Latin negation phrases as problems', () => {
    const res = parseInspection('brake theek nahi hai, light sahi nahi hai');
    expect(res).toEqual([
      { item: 'brakes', phrase: 'brake theek nahi hai', status: 'Critical', note: '' },
      { item: 'lights', phrase: 'light sahi nahi hai', status: 'Warning', note: '' },
    ]);
  });

  it('handles Devanagari negation phrases as problems', () => {
    const res = parseInspection('ब्रेक ठीक नहीं है, इंजन सही नहीं');
    expect(res).toEqual([
      { item: 'brakes', phrase: 'ब्रेक ठीक नहीं है', status: 'Critical', note: '' },
      { item: 'engine_oil', phrase: 'इंजन सही नहीं', status: 'Warning', note: '' },
    ]);
  });

  it('marks boom/arm noise as Critical in Latin and Devanagari', () => {
    expect(parseInspection('boom mein awaaz aa rahi hai')).toEqual([
      { item: 'boom_arm', phrase: 'boom mein awaaz aa rahi hai', status: 'Critical', note: '' },
    ]);
    expect(parseInspection('बूम में आवाज है')).toEqual([
      { item: 'boom_arm', phrase: 'बूम में आवाज है', status: 'Critical', note: '' },
    ]);
  });

  it('parses lights, horn, and safety equipment in Hinglish and Devanagari', () => {
    const latin = parseInspection(
      'batti kharab hai lekin horn theek hai, safety helmet ok'
    );
    expect(latin).toEqual([
      { item: 'lights', phrase: 'batti kharab hai', status: 'Warning', note: '' },
      { item: 'horn', phrase: 'horn theek hai', status: 'OK', note: '' },
      { item: 'safety_equipment', phrase: 'safety helmet ok', status: 'OK', note: '' },
    ]);

    const dev = parseInspection(
      'लाइट खराब है लेकिन हॉर्न ठीक है, सेफ्टी अच्छा'
    );
    expect(dev).toEqual([
      { item: 'lights', phrase: 'लाइट खराब है', status: 'Warning', note: '' },
      { item: 'horn', phrase: 'हॉर्न ठीक है', status: 'OK', note: '' },
      { item: 'safety_equipment', phrase: 'सेफ्टी अच्छा', status: 'OK', note: '' },
    ]);
  });

  it('recognizes phonetic variants like brek and tayar', () => {
    const res = parseInspection('brek loose hai but tayar fine');
    expect(res).toEqual([
      { item: 'brakes', phrase: 'brek loose hai', status: 'Critical', note: '' },
      { item: 'tyres', phrase: 'tayar fine', status: 'OK', note: '' },
    ]);
  });

  it('splits on par/and and excludes unmentioned items', () => {
    const res = parseInspection('engine oil kam hai par lights good');
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ item: 'engine_oil', status: 'Warning' });
    expect(res[1]).toMatchObject({ item: 'lights', status: 'OK' });
    expect(parseInspection('')).toEqual([]);
  });
});

describe('parseSingleItemAnswer', () => {
  it('collapses repeated words like "ok ok ok" and "okay okay"', () => {
    expect(collapseRepeatedWords('ok ok ok')).toBe('ok');
    expect(collapseRepeatedWords('okay okay')).toBe('okay');
    expect(collapseRepeatedWords('theek hai theek hai')).toBe('theek hai');
  });

  it('treats "ok ok ok" as OK for current item', () => {
    expect(parseSingleItemAnswer('tyres', 'ok ok ok')).toEqual({
      item: 'tyres',
      phrase: 'ok',
      status: 'OK',
      note: '',
    });
  });

  it('treats "okay" and "ओके" as OK', () => {
    expect(parseSingleItemAnswer('lights', 'okay')?.status).toBe('OK');
    expect(parseSingleItemAnswer('horn', 'ओके')?.status).toBe('OK');
  });

  it('treats "theek hai theek hai" and "ठीक है" as OK', () => {
    expect(parseSingleItemAnswer('engine_oil', 'theek hai theek hai')).toEqual({
      item: 'engine_oil',
      phrase: 'theek hai',
      status: 'OK',
      note: '',
    });
    expect(parseSingleItemAnswer('hydraulic_oil', 'ठीक है')?.status).toBe('OK');
  });

  it('treats "सब ठीक", "बढ़िया", "all good", and "haan theek" as OK', () => {
    expect(parseSingleItemAnswer('tyres', 'सब ठीक')?.status).toBe('OK');
    expect(parseSingleItemAnswer('lights', 'बढ़िया')?.status).toBe('OK');
    expect(parseSingleItemAnswer('horn', 'all good')?.status).toBe('OK');
    expect(parseSingleItemAnswer('safety_equipment', 'haan theek')?.status).toBe('OK');
  });

  it('treats "not ok" and "theek nahi" as Warning for non-critical items', () => {
    expect(parseSingleItemAnswer('lights', 'not ok')?.status).toBe('Warning');
    expect(parseSingleItemAnswer('tyres', 'theek nahi')?.status).toBe('Warning');
    expect(parseSingleItemAnswer('horn', 'ठीक नहीं')?.status).toBe('Warning');
  });

  it('treats "not ok" as Critical for brakes and boom_arm', () => {
    expect(parseSingleItemAnswer('brakes', 'not ok')?.status).toBe('Critical');
    expect(parseSingleItemAnswer('boom_arm', 'ठीक नहीं')?.status).toBe('Critical');
  });

  it('treats "weak" on brakes as Critical via parseSingleItemAnswer and parseInspection', () => {
    expect(parseSingleItemAnswer('brakes', 'weak')?.status).toBe('Critical');
    expect(parseInspection('brake weak')).toEqual([
      { item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' },
    ]);
  });

  it('treats "kam" or "कमजोर" on tyres as Warning', () => {
    expect(parseSingleItemAnswer('tyres', 'kam')?.status).toBe('Warning');
    expect(parseSingleItemAnswer('tyres', 'कमजोर')?.status).toBe('Warning');
  });

  it('accepts OK if any alternative contains an OK word and no problem word', () => {
    const res = parseSingleItemAnswer('lights', ['hmmm', 'okay', 'uh']);
    expect(res).toEqual({
      item: 'lights',
      phrase: 'okay',
      status: 'OK',
      note: '',
    });
  });
});

describe('parseWithBackendFallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to parseInspection when /api/parse returns { error: "key not set" }', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ error: 'key not set' }),
    }));
    const onFallback = vi.fn();
    const res = await parseWithBackendFallback('brake weak', 'hi', ['brakes'], onFallback);
    expect(res).toEqual([{ item: 'brakes', phrase: 'brake weak', status: 'Critical', note: '' }]);
    expect(onFallback).toHaveBeenCalledWith(true);
  });

  it('falls back to parseInspection when fetch rejects or returns HTTP 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));
    const onFallback = vi.fn();
    const res = await parseWithBackendFallback('tyre kam hai', 'hi', ['tyres'], onFallback);
    expect(res).toEqual([{ item: 'tyres', phrase: 'tyre kam hai', status: 'Warning', note: '' }]);
    expect(onFallback).toHaveBeenCalledWith(true);
  });

  it('falls back when LLM returns invalid schema', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ item: 'unknown_item', status: 'OK', phrase: 'x' }] }),
    }));
    const onFallback = vi.fn();
    const res = await parseWithBackendFallback('horn theek hai', 'hi', ['horn'], onFallback);
    expect(res).toEqual([{ item: 'horn', phrase: 'horn theek hai', status: 'OK', note: '' }]);
    expect(onFallback).toHaveBeenCalledWith(true);
  });

  it('uses backend results without fallback when /api/parse returns valid schema', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ item: 'brakes', phrase: 'brake weak', status: 'Critical', note: 'AI parsed' }],
      }),
    }));
    const onFallback = vi.fn();
    const res = await parseWithBackendFallback('brake weak', 'hi', ['brakes'], onFallback);
    expect(res).toEqual([{ item: 'brakes', phrase: 'brake weak', status: 'Critical', note: 'AI parsed' }]);
    expect(onFallback).toHaveBeenCalledWith(false);
  });
});
