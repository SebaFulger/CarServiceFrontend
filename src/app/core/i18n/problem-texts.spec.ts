import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { nextRequest, refuse } from '../../../testing/api';
import { valuesOf } from '../../../testing/files';
import { mistakeIn, openApp } from '../../../testing/open-app';
import { FieldErrorCode } from '../api/models';
import { ProblemCode } from '../api/problem';
import { Language, LANGUAGES, LanguageCode } from './language';
import { ProblemTexts } from './problem-texts';
import { provideTexts } from './provide-texts';

/** Mistakes of the app or the server. All that a person can do is try again, or report the request id. */
const NOBODY_CAN_HELP = [
  'MALFORMED_REQUEST',
  'METHOD_NOT_ALLOWED',
  'NOT_ACCEPTABLE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL_ERROR',
];
/** What only a newer API sends. */
const UNKNOWN = 'SHOP_IS_ON_HOLIDAY';

const GENERAL: Record<LanguageCode, string> = {
  ro: 'Ceva nu a mers. Încearcă din nou. Cod eroare: request-1',
  en: 'Something went wrong. Try again. Error code: request-1',
};

describe('ProblemTexts', () => {
  async function describeAll(language: LanguageCode, codes: string[]): Promise<string[]> {
    TestBed.configureTestingModule({ providers: [provideTexts()] });
    await TestBed.inject(Language).choose(language);
    return codes.map((code) =>
      TestBed.inject(ProblemTexts).describe({
        code: code as ProblemCode,
        fieldErrors: [],
        requestId: 'request-1',
      }),
    );
  }

  it.each(LANGUAGES)('explains every error code of the contract in %s', async (language) => {
    const codes = [...(await valuesOf('ErrorCode')), UNKNOWN];

    const texts = await describeAll(language, codes);

    expect(codes.filter((_code, index) => texts[index] === GENERAL[language])).toEqual([
      ...NOBODY_CAN_HELP,
      UNKNOWN,
    ]);
    expect(texts.filter((text) => !/^\p{Lu}.+[.\d]$/u.test(text) || /[_{]/.test(text))).toEqual([]);
  });

  it('says nothing in English to someone who reads Romanian', async () => {
    const codes = await valuesOf('ErrorCode');
    const english = await describeAll('en', codes);
    await TestBed.inject(Language).choose('ro');
    const romanian = codes.map((code) =>
      TestBed.inject(ProblemTexts).describe({ code: code as ProblemCode, fieldErrors: [] }),
    );

    expect(codes.filter((_code, index) => romanian[index] === english[index])).toEqual([]);
  });

  it.each([
    {
      language: 'ro',
      open: 'Continuă',
      labels: ['Numele service-ului', 'Numele tău', 'Parolă'],
      button: 'Creează contul',
      general: 'Verifică ce ai scris aici.',
    },
    {
      language: 'en',
      open: 'Continue',
      labels: ['Shop name', 'Your name', 'Password'],
      button: 'Create account',
      general: 'Check what you typed here.',
    },
  ] as const)(
    'has a text of its own for every field code of the contract in $language',
    async ({ language, open, labels, button, general }) => {
      const user = await openApp('/confirm-registration#token-1', { language });
      await user.click(await screen.findByRole('button', { name: open }));
      (await nextRequest('POST', '/api/v1/auth/register/lookup')).flush({ email: 'a@b.ro' });
      await screen.findByRole('button', { name: button });
      for (const label of labels) {
        await user.type(screen.getByLabelText(label), 'ioana.serban@atelier-nord.test');
      }
      const field = screen.getByLabelText(labels[0]);

      const texts: string[] = [];
      for (const code of [...(await valuesOf('FieldErrorCode')), UNKNOWN]) {
        await user.click(screen.getByRole('button', { name: button }));
        refuse(
          await nextRequest('POST', '/api/v1/auth/register/confirm'),
          400,
          'VALIDATION_FAILED',
          {
            fields: { shopName: code as FieldErrorCode },
          },
        );
        await waitFor(() => {
          const text = mistakeIn(field) ?? '';
          expect(['', texts.at(-1)]).not.toContain(text);
          texts.push(text);
        });
      }

      expect(texts.pop()).toBe(general);
      expect(new Set(texts).size).toBe(texts.length);
      expect(texts.filter((text) => !/^\p{Lu}[^_{]+\.$/u.test(text))).toEqual([]);
    },
  );
});
