import { platesIn } from './plates';

describe('platesIn', () => {
  it.each([
    ['CJ 12 STF', 'CJ12STF'],
    ['cj-12-stf', 'CJ12STF'],
    ['B 44 HCM', 'B44HCM'],
    ['B 123 ABC', 'B123ABC'],
    ['BC 011445', 'BC011445'],
    ['SM 05 101', 'SM05101'],
    ['MAI 52378', 'MAI52378'],
  ])('finds the Romanian plate %s', (line, plate) => {
    expect(platesIn([[line]])).toEqual([plate]);
  });

  it.each([
    ['the band of the EU', ['RO CJ 12 STF']],
    ['the band of the EU as a line of its own', ['RO', 'CJ 12 STF']],
    ['the band of the EU without a gap', ['ROCJ12STF']],
    ['the edge of the plate', ['.CJ 12 STF I']],
    ['a round sticker in the middle', ['CJI', '12 STF']],
    ['a second row', ['CJ 12', 'STF']],
    ['a second row and a sticker', ['CJ®', '12', 'STF']],
    ['a dealer', ['CJ 12 STF', 'www.dacia-cluj.ro 0264 700 000']],
    ['a name on the car', ['DACIA', 'LOGAN MCV', 'CJ 12 STF']],
  ])('is not put off by %s', (_what, lines) => {
    expect(platesIn([lines])).toEqual(['CJ12STF']);
  });

  it.each([
    ['O and I for digits', 'CJ I2 STF', 'CJ12STF'],
    ['0 and 1 for letters', '1S 12 0IL', 'IS12OIL'],
    ['B, S and Z for digits', 'NT 0B UXV', 'NT08UXV'],
    ['8 for a letter', 'CJ 12 A8C', 'CJ12ABC'],
    ['Russian letters', '4 МДI 52378', 'MAI52378'],
    ['an accent in the dirt', 'CJ 12 ȘTF', 'CJ12STF'],
  ])('knows from the place what a sign must be: %s', (_what, line, plate) => {
    expect(platesIn([[line]])[0]).toBe(plate);
  });

  it('puts first what most looks at the photo agree on', () => {
    expect(platesIn([['CJ 12 STE'], ['CJ 12 STF'], ['nimic'], ['CJ 12 STF']])).toEqual([
      'CJ12STF',
      'CJ12STE',
    ]);
  });

  it('offers a few at most', () => {
    const cars = ['CJ 10 AAA', 'CJ 11 AAA', 'CJ 12 AAA', 'CJ 13 AAA', 'CJ 14 AAA'];
    expect(platesIn([cars])).toHaveLength(4);
  });

  it('offers another text only where no Romanian plate is', () => {
    expect(platesIn([['M AB 1234', 'BMW']])).toEqual(['MAB1234']);
    expect(platesIn([['M AB 1234'], ['CJ 12 STF']])).toEqual(['CJ12STF']);
  });

  it.each([
    [['DACIA', 'LOGAN', 'TROSTER', 'CLIO ABC']],
    [['0744 118 203']],
    [['ATELIER AUTO NORD SRL']],
    [[]],
  ])('finds none in %j', (lines) => {
    expect(platesIn([lines])).toEqual([]);
  });

  it('knows that no Romanian plate has the number 00', () => {
    expect(platesIn([['CJ 00 ABC'], ['CJ 12 STF']])).toEqual(['CJ12STF']);
  });
});
