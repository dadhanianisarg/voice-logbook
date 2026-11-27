import { describe, it, expect } from 'vitest';
import { matchMachine } from './machineMatcher.js';

describe('matchMachine', () => {
  it('matches standard Latin machine names', () => {
    expect(matchMachine('Crane 2')?.id).toBe('crane-2');
    expect(matchMachine('JCB 5')?.id).toBe('jcb-5');
    expect(matchMachine('Truck 7')?.id).toBe('truck-7');
  });

  it('matches Hindi number words in Latin script', () => {
    expect(matchMachine('crane do')?.id).toBe('crane-2');
    expect(matchMachine('jcb paanch')?.id).toBe('jcb-5');
    expect(matchMachine('truck saat')?.id).toBe('truck-7');
  });

  it('matches English number words', () => {
    expect(matchMachine('crane two')?.id).toBe('crane-2');
    expect(matchMachine('jcb five')?.id).toBe('jcb-5');
    expect(matchMachine('truck seven')?.id).toBe('truck-7');
  });

  it('matches Devanagari machine names with ASCII digits', () => {
    expect(matchMachine('क्रेन 2')?.id).toBe('crane-2');
    expect(matchMachine('जेसीबी 5')?.id).toBe('jcb-5');
    expect(matchMachine('ट्रक 7')?.id).toBe('truck-7');
  });

  it('matches Devanagari machine names with Devanagari digits', () => {
    expect(matchMachine('क्रेन २')?.id).toBe('crane-2');
    expect(matchMachine('जेसीबी ५')?.id).toBe('jcb-5');
    expect(matchMachine('ट्रक ७')?.id).toBe('truck-7');
  });

  it('matches Devanagari machine names with Devanagari number words', () => {
    expect(matchMachine('क्रेन दो')?.id).toBe('crane-2');
    expect(matchMachine('जेसीबी पांच')?.id).toBe('jcb-5');
    expect(matchMachine('ट्रक सात')?.id).toBe('truck-7');
  });

  it('matches reversed order', () => {
    expect(matchMachine('2 crane')?.id).toBe('crane-2');
    expect(matchMachine('5 jcb')?.id).toBe('jcb-5');
  });

  it('matches without spaces', () => {
    expect(matchMachine('crane2')?.id).toBe('crane-2');
    expect(matchMachine('7ट्रक')?.id).toBe('truck-7');
  });

  it('matches unique machine type when no number is given', () => {
    expect(matchMachine('crane')?.id).toBe('crane-2');
    expect(matchMachine('जेसीबी')?.id).toBe('jcb-5');
    expect(matchMachine('truck')?.id).toBe('truck-7');
  });

  it('returns null when number does not match or input is empty/unknown', () => {
    expect(matchMachine('crane 9')).toBeNull();
    expect(matchMachine('jcb 2')).toBeNull();
    expect(matchMachine('hello')).toBeNull();
    expect(matchMachine('')).toBeNull();
  });
});
