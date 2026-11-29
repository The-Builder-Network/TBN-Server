import { UK_PHONE_E164, normaliseUkPhone } from './uk-phone.js';

const ok = (s: string) => UK_PHONE_E164.test(normaliseUkPhone(s));

describe('UK phone', () => {
  it.each([
    ['07911 123456', '+447911123456'],
    ['+44 7911 123456', '+447911123456'],
    ['+44 (0)7911 123456', '+447911123456'],
    ['0044 7911123456', '+447911123456'],
    ['447911123456', '+447911123456'],
    ['7911123456', '+447911123456'],
    ['020 7946 0958', '+442079460958'],
    ['0113 496 0000', '+441134960000'],
    ['03069 990000', '+443069990000'],
  ])('normalises %s', (input, out) =>
    expect(normaliseUkPhone(input)).toBe(out),
  );

  it.each([
    '',
    '12345',
    '0800 123 4567', // freephone
    '09061234567', // premium
    '07011 123456', // personal
    '+1 415 555 2671', // US
    '+33 6 12 34 56 78', // FR
    '07911 12345', // too short
    '07911 1234567', // too long
    'abc',
  ])('rejects %s', (s) => expect(ok(s)).toBe(false));
});
