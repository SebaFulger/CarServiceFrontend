import { readAmount, readKilometres } from './numbers';

describe('readAmount', () => {
  it.each([
    ['875,50', 875.5],
    ['875,5', 875.5],
    ['875.50', 875.5],
    ['875', 875],
    ['875,', 875],
    ['0', 0],
    ['0,05', 0.05],
    ['007', 7],
    ['1.980', 1980],
    ['1.980,00', 1980],
    ['1,980.00', 1980],
    ['1 980,50', 1980.5],
    ['1\u00a0980,50', 1980.5],
    ['1.234.567', 1234567],
    ['1,234,567', 1234567],
    ['1.234.567,89', 1234567.89],
    [' 640 ', 640],
    ['9.999.999.999,99', 9999999999.99],
    ['9999999999,99', 9999999999.99],
  ])('reads %s as %d', (typed, value) => {
    expect(readAmount(typed, '.')).toEqual({ value });
  });

  it.each([
    ['1,980', 'TOO_MANY_DECIMALS'],
    ['875,505', 'TOO_MANY_DECIMALS'],
    ['1.980,505', 'TOO_MANY_DECIMALS'],
    ['1.9805', 'TOO_MANY_DECIMALS'],
    ['10.000.000.000', 'OUT_OF_RANGE'],
    ['12345678901', 'OUT_OF_RANGE'],
    ['875 lei', 'INVALID_FORMAT'],
    ['-5', 'INVALID_FORMAT'],
    ['1e3', 'INVALID_FORMAT'],
    ['12.34,56', 'INVALID_FORMAT'],
    ['1.980.5', 'INVALID_FORMAT'],
    ['1,2,3', 'INVALID_FORMAT'],
    [',', 'INVALID_FORMAT'],
    ['8 75', 'INVALID_FORMAT'],
  ])('refuses %s with %s', (typed, error) => {
    expect(readAmount(typed, '.')).toEqual({ error });
  });

  it('follows the language where a mark could mean two things', () => {
    expect(readAmount('1,980', ',')).toEqual({ value: 1980 });
    expect(readAmount('1.980', ',')).toEqual({ error: 'TOO_MANY_DECIMALS' });
  });

  it('does not take half a leu for five hundred', () => {
    expect(readAmount('0.500', '.')).toHaveProperty('error');
  });

  it('sends every amount exactly as it was typed', () => {
    for (const typed of ['0,1', '0,29', '1,15', '4,35', '1234567890,12', '9999999999,99']) {
      const reading = readAmount(typed, '.');
      const sent = JSON.stringify(reading);
      expect(sent).toBe(`{"value":${typed.replace(',', '.')}}`);
    }
  });
});

describe('readKilometres', () => {
  it.each([
    ['142380', 142380],
    ['142.380', 142380],
    ['142,380', 142380],
    ['142 380', 142380],
    ['1.142.380', 1142380],
    ['0', 0],
    ['9999999', 9999999],
  ])('reads %s as %d', (typed, value) => {
    expect(readKilometres(typed)).toEqual({ value });
  });

  it.each([
    ['142380 km', 'INVALID_FORMAT'],
    ['142.38', 'INVALID_FORMAT'],
    ['142,5', 'INVALID_FORMAT'],
    ['-1', 'INVALID_FORMAT'],
    ['10000000', 'OUT_OF_RANGE'],
  ])('refuses %s with %s', (typed, error) => {
    expect(readKilometres(typed)).toEqual({ error });
  });
});
