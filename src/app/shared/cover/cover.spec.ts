import { ApplicationInitStatus, inputBinding, outputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';
import { textOf } from '../../../testing/open-app';
import { provideTexts } from '../../core/i18n/provide-texts';
import { Locked } from './locked';
import { Outdated } from './outdated';

describe('what lies over the app of a phone', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(async () => {
    localStorage.setItem('carservice.language', 'ro');
    TestBed.configureTestingModule({ providers: [provideTexts()] });
    await TestBed.inject(ApplicationInitStatus).donePromise;
  });

  async function show<Page>(
    page: new () => Page,
    options: Parameters<typeof TestBed.createComponent<Page>>[1],
  ): Promise<void> {
    const fixture = TestBed.createComponent(page, options);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  }

  describe('Locked', () => {
    const failed = signal(false);
    const busy = signal(false);
    const pressed: string[] = [];

    beforeEach(async () => {
      failed.set(false);
      busy.set(false);
      pressed.length = 0;
      await show(Locked, {
        bindings: [
          inputBinding('failed', failed),
          inputBinding('busy', busy),
          outputBinding('unlock', () => pressed.push('unlock')),
          outputBinding('usePassword', () => pressed.push('password')),
        ],
      });
    });

    it('says so first, and asks for the finger or the password', async () => {
      const heading = screen.getByRole('heading', { name: 'Aplicația este blocată' });
      expect(document.activeElement).toBe(heading);
      expect(screen.queryByRole('alert')).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Deblochează' }));
      await user.click(screen.getByRole('button', { name: 'Intră cu parola' }));

      expect(pressed).toEqual(['unlock', 'password']);
    });

    it('does not ask twice at once, but always lets people use their password', async () => {
      busy.set(true);
      TestBed.tick();

      await user.click(screen.getByRole('button', { name: 'Deblochează' }));
      await user.click(screen.getByRole('button', { name: 'Intră cu parola' }));

      expect(pressed).toEqual(['password']);
    });

    it('says when somebody was not recognised', () => {
      failed.set(true);
      TestBed.tick();

      expect(textOf(screen.getByRole('alert'))).toBe(
        'Nu te-am recunoscut. Încearcă din nou sau intră cu parola.',
      );
    });
  });

  describe('Outdated', () => {
    it('leads to the store', async () => {
      const opened = vi.fn();
      await show(Outdated, {
        bindings: [inputBinding('store', () => true), outputBinding('openStore', opened)],
      });

      const heading = screen.getByRole('heading', { name: 'Aplicația trebuie actualizată' });
      expect(document.activeElement).toBe(heading);
      await user.click(screen.getByRole('button', { name: 'Deschide magazinul de aplicații' }));
      expect(opened).toHaveBeenCalledOnce();
    });

    it('says how much waits for the update, and leads to what the phone still knows', async () => {
      const read = vi.fn();
      await show(Outdated, {
        bindings: [
          inputBinding('store', () => true),
          inputBinding('waiting', () => 3),
          inputBinding('readable', () => true),
          outputBinding('read', read),
        ],
      });

      expect(
        screen.getByText('Așteaptă pe telefon și pleacă după actualizare: 3 lucrări sau poze.'),
      ).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Vezi ce e pe telefon' }));
      expect(read).toHaveBeenCalledOnce();
    });

    it('offers no button that leads nowhere', async () => {
      await show(Outdated, { bindings: [inputBinding('store', () => false)] });

      expect(screen.getByText(/^Versiunea aceasta nu mai merge cu serverul/)).toBeTruthy();
      expect(screen.queryByRole('button')).toBeNull();
    });
  });
});
