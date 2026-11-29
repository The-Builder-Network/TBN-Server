import type { TransformFnParams } from 'class-transformer';

/**
 * UK numbers only, stored as E.164 ("+447911123456"). National part (after +44)
 * is 10 digits: a mobile (07[1-57-9]…) or a 01/02/03 geographic/non-geographic
 * number. Premium (09), freephone (08), personal (070) and pager (076) ranges
 * are not accepted as contact numbers.
 */
export const UK_PHONE_E164 = /^\+44(?:[123]\d{9}|7[1-57-9]\d{8})$/;
export const UK_PHONE_MESSAGE =
  'Enter a valid UK phone number (e.g. 07911 123456 or +44 7911 123456)';

/**
 * Turns "07911 123456", "+44 (0)7911 123456", "0044 7911123456" or "7911123456"
 * into "+447911123456". Anything that doesn't reduce to +44 + 10 digits is
 * returned unchanged so validation (UK_PHONE_E164) can reject it.
 */
export function normaliseUkPhone(raw: string): string {
  let s = raw
    .trim()
    .replace(/\(0\)/g, '')
    .replace(/[\s().-]/g, '');
  if (s.startsWith('+44')) s = s.slice(3);
  else if (s.startsWith('0044')) s = s.slice(4);
  else if (s.startsWith('44') && s.length === 12) s = s.slice(2);
  else if (s.startsWith('0')) s = s.slice(1);
  if (s.startsWith('0')) s = s.slice(1); // "+44 07911…" typo
  return /^\d{10}$/.test(s) ? `+44${s}` : raw;
}

/** class-transformer helper: normalise before @Matches(UK_PHONE_E164). */
export function toUkPhone({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') return value;
  return value.trim() === '' ? undefined : normaliseUkPhone(value);
}
