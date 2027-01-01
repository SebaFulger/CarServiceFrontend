import { TestBed } from '@angular/core/testing';
import en from '../../../i18n/en.json';
import ro from '../../../i18n/ro.json';
import { Language } from './language';
import { provideTexts } from './provide-texts';
import { Texts } from './texts';

function flatten(tree: object, path = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((all, [name, value]) => {
    const key = path === '' ? name : `${path}.${name}`;
    return typeof value === 'string'
      ? { ...all, [key]: value }
      : { ...all, ...flatten(value as object, key) };
  }, {});
}

function placeholders(text: string | undefined): string[] {
  return [...(text ?? '').matchAll(/\{\{ (\w+) \}\}/g)].map((match) => match[1]).sort();
}

describe('language files', () => {
  const romanian = flatten(ro);
  const english = flatten(en);

  it('have the same keys', () => {
    expect(Object.keys(english).sort()).toEqual(Object.keys(romanian).sort());
  });

  it('use the same placeholders', () => {
    const differing = Object.keys(romanian).filter(
      (key) => placeholders(romanian[key]).join() !== placeholders(english[key]).join(),
    );

    expect(differing).toEqual([]);
  });

  it('write every placeholder in the one form that is filled in', () => {
    const texts = [...Object.values(romanian), ...Object.values(english)];

    expect(texts.filter((text) => /[{}]/.test(text.replace(/\{\{ \w+ \}\}/g, '')))).toEqual([]);
  });

  it('have no empty text', () => {
    const texts = [...Object.entries(romanian), ...Object.entries(english)];

    expect(texts.filter(([, text]) => text.trim() === '')).toEqual([]);
  });

  it('write ș and ț with a comma below, not with a cedilla', () => {
    expect(Object.values(romanian).filter((text) => /[şţŞŢ]/.test(text))).toEqual([]);
  });
});

describe('Texts', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTexts()] });
    await TestBed.inject(Language).choose('ro');
  });

  it.each([
    [0, '0 mașini'],
    [1, '1 mașină'],
    [2, '2 mașini'],
    [19, '19 mașini'],
    [20, '20 de mașini'],
    [21, '21 de mașini'],
    [100, '100 de mașini'],
    [101, '101 mașini'],
    [119, '119 mașini'],
    [120, '120 de mașini'],
    [143, '143 de mașini'],
    [1240, '1.240 de mașini'],
  ])('counts %i vehicles in Romanian', (count, text) => {
    expect(TestBed.inject(Texts).count('count.vehicles', count)).toBe(text);
  });

  it('counts in English after the language has changed', async () => {
    const { count } = TestBed.inject(Texts);
    await TestBed.inject(Language).choose('en');

    expect([0, 1, 2, 1240].map((number) => count('count.vehicles', number))).toEqual([
      '0 vehicles',
      '1 vehicle',
      '2 vehicles',
      '1,240 vehicles',
    ]);
  });

  it('fills in what people have typed as it is', () => {
    const { t } = TestBed.inject(Texts);

    expect(t('shell.backTo', { page: '{{ page }} $& <b>' })).toBe('Înapoi la {{ page }} $& <b>');
  });
});
