import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { openApp } from '../../../testing/open-app';
import { PushQuestions } from './push-questions';

describe('PushQuestions', () => {
  it.each([
    ['Da, anunță-mă', true],
    ['Nu acum', false],
  ])('says what is announced, and takes "%s" for an answer', async (button, wanted) => {
    const user = await openApp('/sign-in');
    const answer = TestBed.inject(PushQuestions).offer();

    const question = await screen.findByRole('alertdialog', {
      name: 'Te anunțăm pe telefonul acesta?',
    });
    expect(question.textContent).toContain('Pe ecranul blocat nu apare niciun nume');
    await user.click(screen.getByRole('button', { name: button }));

    expect(await answer).toBe(wanted);
  });

  it('names the notifications for the settings of Android', async () => {
    await openApp('/sign-in');

    expect(TestBed.inject(PushQuestions).channel()).toBe('Lucrări și programări');
  });
});
