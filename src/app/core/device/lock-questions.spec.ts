import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { openApp } from '../../../testing/open-app';
import { LockQuestions } from './lock-questions';

describe('LockQuestions', () => {
  it.each([
    ['Blochează aplicația', true],
    ['Nu acum', false],
  ])('offers the lock and takes "%s" for an answer', async (button, wanted) => {
    const user = await openApp('/sign-in');
    const answer = TestBed.inject(LockQuestions).offer();

    await screen.findByRole('alertdialog', { name: 'Blochezi aplicația cu amprenta sau fața?' });
    await user.click(screen.getByRole('button', { name: button }));

    expect(await answer).toBe(wanted);
  });

  it('tells the system what it is asking for', async () => {
    await openApp('/sign-in', { language: 'en' });

    expect(TestBed.inject(LockQuestions).reason()).toBe('Unlock CarService');
  });
});
