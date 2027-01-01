import { hasMobileNumber, isSamePhone } from './phone-number';

describe('a field for a phone', () => {
  it.each([
    '0744123456',
    '0744.123-456',
    '(0744) 123/456',
    '+40 744 123 456',
    '+40 (0)744 123 456',
    '0040744123456',
    '0744 123 456 / 0264 555 018',
    '0264 555 018 / 0745 111 222',
  ])('has a number that may get an SMS: %s', (typed) => {
    expect(hasMobileNumber(typed)).toBe(true);
  });

  it.each([
    ['a landline', '0264 555 018'],
    ['two landlines', '0264 555 018 / 021 312 34 56'],
    ['one from abroad', '+49 151 23456789'],
    ['one from Moldova', '+373 69 123 456'],
    ['one that is too short', '0744 123 45'],
    ['nothing but signs', '-----'],
  ])('has none with %s', (_, typed) => {
    expect(hasMobileNumber(typed)).toBe(false);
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
