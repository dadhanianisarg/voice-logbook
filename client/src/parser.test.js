import { describe, it, expect } from 'vitest';
import { parseInspection } from './parser.js';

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
