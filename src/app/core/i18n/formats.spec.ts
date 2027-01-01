import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { currentUser } from '../../../testing/api';
import { ShopSummary } from '../api/models';
import { Session } from '../session/session';
import { Formats } from './formats';
import { Language, LanguageCode } from './language';
import { provideTexts } from './provide-texts';

describe('Formats', () => {
  const shop = signal<ShopSummary | undefined>(undefined);

  async function formats(language: LanguageCode): Promise<Formats> {
    shop.set(currentUser().shop);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideTexts(), { provide: Session, useValue: { shop } }],
    });
    await TestBed.inject(Language).choose(language);
    return TestBed.inject(Formats);
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  /** Intl separates units with a space that does not break. */
  function plain(text: string): string {
    return text.replace(/[\u00a0\u202f]/g, ' ');
  }

  it('writes money, kilometres and dates the Romanian way', async () => {
    const romanian = await formats('ro');

    expect(plain(romanian.money(1980))).toBe('1.980,00 lei');
    expect(plain(romanian.money(875.5))).toBe('875,50 lei');
    expect(romanian.currencyName()).toBe('lei');
    expect(plain(romanian.kilometres(142380))).toBe('142.380 km');
    expect(romanian.day('2026-12-18')).toBe('18 dec. 2026');
    expect(romanian.longDay('2026-12-18')).toBe('vineri, 18 decembrie 2026');
  });

  it('writes them the English way', async () => {
    const english = await formats('en');

    expect(plain(english.money(1980))).toBe('RON 1,980.00');
    expect(plain(english.kilometres(142380))).toBe('142,380 km');
    expect(english.day('2026-12-18')).toBe('18 Dec 2026');
    // Some versions of the same browser put spaces around the line.
    expect(english.period('2027-01-11', '2027-01-17')).toMatch(/^11\s?–\s?17 January 2027$/);
    expect(english.weekday('2027-01-12', 'short')).toBe('Tue');
  });

  it('keeps every digit of the largest total', async () => {
    expect(plain((await formats('ro')).money(9999999999.99))).toBe('9.999.999.999,99 lei');
  });

  it('uses the currency of the shop', async () => {
    const romanian = await formats('ro');
    shop.set({ ...currentUser().shop, currency: 'EUR' });

    expect(plain(romanian.money(12.5))).toBe('12,50 €');
  });

  it('takes the day from the time zone of the shop', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T22:30:00Z') });
    const romanian = await formats('ro');
    expect(romanian.today()).toBe('2026-12-22');
    expect(romanian.dayOf('2026-12-21T22:30:00Z')).toBe('22 dec. 2026');

    shop.set({ ...currentUser().shop, timeZone: 'America/New_York' });
    expect(romanian.today()).toBe('2026-12-21');
  });

  it('reads the clock of the shop, on the hour of midnight and on both sides of summer time', async () => {
    const romanian = await formats('ro');
    const at = (moment: string) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(moment) });
      return romanian.timeNow();
    };

    expect(at('2027-01-12T22:00:00Z')).toBe('00:00');
    expect(at('2027-03-27T08:05:00Z')).toBe('10:05');
    expect(at('2027-03-28T07:05:00Z')).toBe('10:05');
    expect(at('2027-10-30T07:00:00Z')).toBe('10:00');
    expect(at('2027-10-31T08:00:00Z')).toBe('10:00');
  });

  it('writes the size of files, and nothing as nothing', async () => {
    const romanian = await formats('ro');

    expect([0, 12, 640_400, 84_000_000].map((bytes) => romanian.fileSize(bytes))).toEqual([
      '0 kB',
      '1 kB',
      '640 kB',
      '84 MB',
    ]);
  });

  it.each(['Pacific/Auckland', 'America/Los_Angeles', 'UTC'])(
    'follows the calendar of the shop on a device that is set to %s',
    async (timeZone) => {
      vi.stubEnv('TZ', timeZone);
      const romanian = await formats('ro');
      const todayAt = (moment: string) => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date(moment) });
        return romanian.today();
      };

      // The last minute and the first one of a year, and of a month in summer time.
      expect(todayAt('2026-12-31T21:59:00Z')).toBe('2026-12-31');
      expect(todayAt('2026-12-31T22:00:00Z')).toBe('2027-01-01');
      expect(todayAt('2026-06-30T20:59:00Z')).toBe('2026-06-30');
      expect(todayAt('2026-06-30T21:00:00Z')).toBe('2026-07-01');
      expect(romanian.day('2026-12-18')).toBe('18 dec. 2026');
      expect(romanian.weekday('2027-03-28', 'long')).toBe('duminică');
      expect(romanian.dayOfWeek('2027-10-31')).toBe('dum., 31 oct.');
      expect(plain(romanian.period('2027-03-27', '2027-03-28'))).toBe('27–28 martie 2027');
      expect(romanian.dayOf('2026-12-31T22:00:00Z')).toBe('1 ian. 2027');
    },
  );
});
