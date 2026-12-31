import { inject, Injectable } from '@angular/core';
import { NoticeKind, Shop } from '../../core/api/models';
import { addDays } from '../../core/i18n/days';
import { codeOf, LANGUAGE_LOCALES } from '../../core/i18n/language';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

/** What the server leaves out of a name, because mail programs would make a link of it. */
const NOT_PLAIN = /[^\p{L}\p{Nd}&'+-]+/gu;
const LONGEST_NAME = 60;

const TIME = '10:00';
const MILEAGE = 152_500;

const SENTENCES: Record<NoticeKind, readonly TextKey[]> = {
  APPOINTMENT: ['message.confirmed', 'message.tomorrow', 'message.moved', 'message.cancelled'],
  INSPECTION: ['message.inspection'],
  INSURANCE: ['message.insurance'],
  ROAD_TAX: ['message.roadTax'],
  MAINTENANCE: ['message.maintenance', 'message.maintenancePassed'],
};

export interface ExampleEmail {
  readonly from: string;
  readonly subject: string;
  /** One paragraph each. */
  readonly text: readonly string[];
}

/**
 * The messages as a customer gets them, with a made-up car: in the language of the shop, whatever the one on the screen is,
 * and with its name as the server writes it. The sentences are the ones of the API, which has them in `texts/messages`.
 */
@Injectable({ providedIn: 'root' })
export class NoticeExamples {
  private readonly texts = inject(Texts);

  sentencesOf(kind: NoticeKind, shop: Shop, today: string): string[] {
    const language = codeOf(shop.language);
    const locale = LANGUAGE_LOCALES[language];
    const say = (key: TextKey, params?: Record<string, string>) =>
      this.texts.say(language, key, params);
    const day = addDays(today, 30);
    const inWords = (options: Intl.DateTimeFormatOptions, of = day) =>
      new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(of));
    const short = {
      day: language === 'ro' ? '2-digit' : 'numeric',
      month: language === 'ro' ? '2-digit' : 'short',
      year: 'numeric',
    } as const;
    return SENTENCES[kind].map((key) => {
      const sentence = say(key, {
        plate: say('message.examplePlate'),
        work: say('message.exampleWork'),
        km: new Intl.NumberFormat(locale).format(MILEAGE),
        time: TIME,
        weekday: inWords({ weekday: 'long' }),
        day: inWords(short, key === 'message.maintenancePassed' ? addDays(today, -5) : day),
      });
      return sentence.charAt(0).toLocaleUpperCase(locale) + sentence.slice(1);
    });
  }

  email(kind: NoticeKind, shop: Shop, today: string): ExampleEmail {
    const language = codeOf(shop.language);
    const name = plain(shop.name);
    const [subject] = this.sentencesOf(kind, shop, today);
    const place = [shop.address, shop.city]
      .flatMap((part) => part?.split(',') ?? [])
      .filter((part) => part.trim() !== '')
      .map(plain)
      .join(', ');
    const phone =
      shop.phone &&
      this.texts.say(language, 'message.phone', {
        phone: shop.phone.replace(/[./]+/g, ' ').trim(),
      });
    return {
      from: this.texts.say(language, 'message.sender', { shop: name }),
      subject,
      text: [
        subject,
        [name, place, phone].filter(Boolean).join('\n'),
        this.texts.say(language, 'message.why', {
          shop: name,
          link: this.texts.say(language, 'message.exampleLink'),
        }),
      ],
    };
  }
}

function plain(name: string): string {
  const words = name.normalize('NFC').replace(NOT_PLAIN, ' ').trim();
  return Array.from(words).slice(0, LONGEST_NAME).join('').trim() || '…';
}
