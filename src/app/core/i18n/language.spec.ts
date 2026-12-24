import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { screen } from '@testing-library/dom';
import { throwError } from 'rxjs';
import { openApp } from '../../../testing/open-app';
import { Language } from './language';
import { provideTexts } from './provide-texts';
import { Texts } from './texts';

describe('Language', () => {
  function browserSpeaks(...languages: string[]): void {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  }

  async function start(): Promise<Language> {
    TestBed.configureTestingModule({ providers: [provideTexts()] });
    const language = TestBed.inject(Language);
    await language.start();
    return language;
  }

  it.each([
    [['en-US', 'ro'], 'en'],
    [['de-DE', 'ro-MD', 'en'], 'ro'],
    [['hu-HU'], 'ro'],
    [[], 'ro'],
  ])('starts with a browser that speaks %j in %s', async (languages, expected) => {
    browserSpeaks(...languages);

    expect((await start()).current()).toBe(expected);
  });

  it('remembers a choice over what the browser speaks', async () => {
    browserSpeaks('en-GB');
    localStorage.setItem('carservice.language', 'ro');

    expect((await start()).current()).toBe('ro');
  });

  it('speaks Romanian when the other texts cannot be downloaded', async () => {
    browserSpeaks('en-GB');
    vi.spyOn(TranslocoService.prototype, 'load').mockReturnValueOnce(
      throwError(() => new TypeError('Failed to fetch')),
    );
    TestBed.configureTestingModule({ providers: [provideTexts()] });
    await TestBed.inject(ApplicationInitStatus).donePromise;

    expect(TestBed.inject(Texts).t('action.cancel')).toBe('Renunță');
  });

  it('changes the page, its title and the language of the document at once', async () => {
    const user = await openApp('/nowhere');
    await screen.findByRole('heading', { name: 'Pagina nu există' });
    expect(document.documentElement.lang).toBe('ro');

    await user.click(screen.getByRole('radio', { name: 'English' }));

    await screen.findByRole('heading', { name: 'Page not found' });
    expect(document.documentElement.lang).toBe('en');
    expect(TestBed.inject(Title).getTitle()).toBe('Page not found · CarService');
    expect(localStorage.getItem('carservice.language')).toBe('en');
  });
});
