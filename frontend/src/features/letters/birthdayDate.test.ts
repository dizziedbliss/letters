import { describe, expect, it } from 'vitest';
import { isBirthday } from './birthdayDate';

describe('isBirthday', () => {
  it('is true on 6 December, every year', () => {
    expect(isBirthday(new Date(2026, 11, 6))).toBe(true);
    expect(isBirthday(new Date(2027, 11, 6, 23, 59))).toBe(true);
    expect(isBirthday(new Date(2031, 11, 6, 0, 0))).toBe(true);
  });

  it('is false on the days around it and on the 6th of other months', () => {
    expect(isBirthday(new Date(2027, 11, 5, 23, 59))).toBe(false);
    expect(isBirthday(new Date(2027, 11, 7))).toBe(false);
    expect(isBirthday(new Date(2027, 10, 6))).toBe(false);
    expect(isBirthday(new Date(2027, 0, 6))).toBe(false);
  });
});
