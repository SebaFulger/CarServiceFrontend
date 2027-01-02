import { vinsIn } from './vins';

const VIN = 'UU1KSD0A658123456';

describe('vinsIn', () => {
  it.each([
    ['alone', [VIN]],
    ['after its code on the registration certificate', [`E ${VIN}`]],
    ['with that code stuck to it', [`E.${VIN}`, 'D.1 DACIA']],
    ['among other words', ['Serie sasiu:', `VIN ${VIN} *`]],
    ['in pieces, as on some stickers', ['UU1 KSD0A6 58123456']],
    ['in small letters', [VIN.toLowerCase()]],
  ])('finds one %s', (_where, lines) => {
    expect(vinsIn([lines])).toEqual([VIN]);
  });

  it('knows that I, O and Q must have been digits', () => {
    expect(vinsIn([['UUIKSDOA658I23456']])).toEqual([VIN]);
    expect(vinsIn([['UU1KSDQA658123456']])).toEqual([VIN]);
  });

  it('puts first what most looks at the photo agree on', () => {
    const other = 'UU1KSD0A658123458';
    expect(vinsIn([[other], [VIN], [VIN]])).toEqual([VIN, other]);
  });

  it.each([
    ['a character missing', VIN.slice(1)],
    ['a long word', 'ELECTROMECANICAAB'],
    ['a phone number and more', '0744 118 203 0264 700 000'],
  ])('finds none in %s', (_what, line) => {
    expect(vinsIn([[line]])).toEqual([]);
  });
});
