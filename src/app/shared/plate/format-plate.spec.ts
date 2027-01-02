import { formatPlate } from './format-plate';

describe('formatPlate', () => {
  it.each([
    ['CJ12STF', 'CJ 12 STF'],
    ['B123KLM', 'B 123 KLM'],
    ['B07ABC', 'B 07 ABC'],
  ])('puts the spaces back into the Romanian plate %s', (stored, shown) => {
    expect(formatPlate(stored)).toBe(shown);
  });

  it.each(['MAB1234', 'AA229BB', 'XY12ABC', 'CJ012345', 'KÜB123', 'B1234KLM'])(
    'shows %s as it is stored',
    (plate) => {
      expect(formatPlate(plate)).toBe(plate);
    },
  );
});
