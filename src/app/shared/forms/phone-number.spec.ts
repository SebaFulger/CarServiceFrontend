import { isRomanianMobile, isSamePhone } from './phone-number';

describe('a number that can get an SMS', () => {
  it.each([
    '0744123456',
    '0744 123 456',
    '0744.123-456',
    '(0744) 123/456',
    '+40 744 123 456',
    '0040744123456',
    '40744123456',
  ])('is %s', (typed) => {
    expect(isRomanianMobile(typed)).toBe(true);
  });

  it.each([
    ['a landline', '0264 555 018'],
    ['one from abroad', '+49 151 23456789'],
    ['one from Moldova', '+373 69 123 456'],
    ['one that is too short', '0744 123 45'],
    ['one that is too long', '0744 123 4567'],
    ['two in one field', '0744 123 456 / 0264 555 018'],
    ['a plus in the wrong place', '07+44123456'],
    ['nothing but signs', '-----'],
  ])('is not %s', (_, typed) => {
    expect(isRomanianMobile(typed)).toBe(false);
  });
});

describe('two ways to write a number', () => {
  it.each([
    ['0744 123 456', '+40 744.123.456', true],
    ['0264 555 018', '0040264555018', true],
    ['', '-', true],
    ['0744 123 456', '0744 123 457', false],
    ['+49 744 123 456', '0744 123 456', false],
    ['0744 123 456', '', false],
  ])('%s and %s', (one, other, same) => {
    expect(isSamePhone(one, other)).toBe(same);
  });
});
