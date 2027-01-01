import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { drawn, mistakeIn, openApp, textOf, typeAlong } from '../../../testing/open-app';
import { VEHICLE } from '../../../testing/records';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';

describe('WorkLines', () => {
  let user: UserEvent;

  beforeEach(async () => {
    user = await openApp('/vehicles/vehicle-logan/service-records/new', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await screen.findByLabelText('Kilometraj');
  });

  function line(number: number): HTMLElement {
    return screen.getByRole('group', { name: `Rândul ${number}` });
  }

  function inLine(number: number, label: string | RegExp): HTMLInputElement {
    return within(line(number)).getByLabelText<HTMLInputElement>(label);
  }

  async function press(name: string): Promise<void> {
    await user.click(screen.getByRole('button', { name }));
    await drawn();
  }

  /** What stands in each line, in order. */
  function descriptions(): string[] {
    return screen.queryAllByLabelText<HTMLInputElement>('Descriere').map(({ value }) => value);
  }

  async function add(...names: string[]): Promise<void> {
    for (const name of names) {
      await press('Adaugă piesă');
      await typeAlong(user, name);
    }
  }

  async function sent(): Promise<unknown> {
    await user.type(screen.getByLabelText('Kilometraj'), '1');
    await user.type(screen.getByLabelText('Ce s-a lucrat'), 'x');
    await press('Salvează lucrarea');
    return (bodyOf(await nextRequest('POST', '/api/v1/service-records')) as { lines: unknown })
      .lines;
  }

  it('adds a line of either kind in one tap, ready to be typed into', async () => {
    await press('Adaugă manoperă');
    expect(document.activeElement).toBe(inLine(1, 'Descriere'));
    await press('Adaugă piesă');
    expect(document.activeElement).toBe(inLine(2, 'Descriere'));

    expect(inLine(1, 'Fel').value).toBe('LABOR');
    expect(inLine(2, 'Fel').value).toBe('PART');
    expect(inLine(2, 'Cantitate').value).toBe('1');
    expect(inLine(2, 'Cantitate').inputMode).toBe('decimal');
    expect(inLine(2, /Preț unitar \(lei\)/).inputMode).toBe('decimal');
  });

  it('sends the lines in the order they are in, with the kind that was chosen last', async () => {
    await add('Ulei{Enter}4,3{Enter}48,50', 'Filtru{Enter}{Enter}45');
    await user.selectOptions(inLine(1, 'Fel'), 'Manoperă');
    await press('Mută rândul 2 mai sus');

    expect(await sent()).toEqual([
      { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 },
      { kind: 'LABOR', description: 'Ulei', quantity: 4.3, unitPrice: 48.5 },
    ]);
  });

  it('goes on with Enter, and does not send the form', async () => {
    await press('Adaugă piesă');
    await typeAlong(user, 'Ulei{Enter}');
    expect(document.activeElement).toBe(inLine(1, 'Cantitate'));
    // What is there is selected, so typing replaces it.
    await typeAlong(user, '2{Enter}10{Enter}');

    expect(inLine(1, 'Cantitate').value).toBe('2');
    expect(document.activeElement).toBe(inLine(2, 'Descriere'));
    expect(inLine(2, 'Fel').value).toBe('PART');
    expect(screen.queryByText('Completează acest câmp.')).toBeNull();
  });

  it('puts a removed line back in its place, with everything in it', async () => {
    await add('Ulei', 'Filtru{Enter}2{Enter}45', 'Bec');
    await press('Șterge rândul 2');

    const back = screen.getByRole('button', { name: 'Pune înapoi „Filtru”' });
    await waitFor(() => {
      expect(document.activeElement).toBe(back);
    });
    expect(textOf(back.parentElement ?? back)).toBe('Ai șters „Filtru”. Pune înapoi');
    expect(descriptions()).toEqual(['Ulei', 'Bec']);
    expect(inLine(2, 'Descriere').value).toBe('Bec');

    await user.click(back);
    await drawn();
    expect(descriptions()).toEqual(['Ulei', 'Filtru', 'Bec']);
    expect(inLine(2, 'Cantitate').value).toBe('2');
    expect(inLine(2, /Preț/).value).toBe('45,00');
    await waitFor(() => {
      expect(document.activeElement).toBe(inLine(2, 'Descriere'));
    });
  });

  it('asks nothing about a line that was removed', async () => {
    await add('Ulei', 'Filtru{Enter}2{Enter}45');
    await press('Șterge rândul 1');

    expect(await sent()).toEqual([
      { kind: 'PART', description: 'Filtru', quantity: 2, unitPrice: 45 },
    ]);
  });

  it('forgets an empty line at once', async () => {
    await press('Adaugă piesă');
    await press('Șterge rândul 1');

    expect(screen.queryByRole('button', { name: /^Pune înapoi/ })).toBeNull();
    expect(descriptions()).toEqual([]);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adaugă manoperă' }));
    });
  });

  it('moves a line past a removed one, keeps the focus and says where it is', async () => {
    await add('Ulei', 'Filtru', 'Bec');
    await press('Șterge rândul 2');
    const down = screen.getByRole('button', { name: 'Mută rândul 1 mai jos' });
    await user.click(down);
    await drawn();

    expect(descriptions()).toEqual(['Bec', 'Ulei']);
    await waitFor(() => {
      expect(document.activeElement).toBe(down);
    });
    expect(screen.getByText('Acum este rândul 2 din 2.')).toBeTruthy();
    expect(down.getAttribute('aria-disabled')).toBe('true');
    await user.click(down);
    expect(descriptions()).toEqual(['Bec', 'Ulei']);
  });

  it.each<[string | RegExp, string, string]>([
    ['Descriere', 'x'.repeat(201), 'Scrie cel mult 200 de caractere.'],
    ['Descriere', ' ', 'Completează acest câmp.'],
    ['Cantitate', '0', 'Scrie un număr între 0,001 și 999999,999.'],
    ['Cantitate', '1,2345', 'Scrie cel mult trei zecimale.'],
    ['Cantitate', 'două', 'Scrie doar cifre, de exemplu 1,5.'],
    [/Preț/, '45,505', 'Scrie cel mult două zecimale.'],
    [/Preț/, 'gratis', 'Scrie doar suma, de exemplu 875,50.'],
    [/Preț/, '10.000.000.000', 'Suma este prea mare.'],
    [/Preț/, '', 'Completează acest câmp.'],
  ])('explains a mistake in %s: "%s"', async (label, typed, text) => {
    await press('Adaugă piesă');
    const field = inLine(1, label);
    fireEvent.input(field, { target: { value: 'ceva' } });
    fireEvent.input(field, { target: { value: typed } });
    fireEvent.blur(field);

    await waitFor(() => {
      expect(mistakeIn(field)).toBe(text);
    });
    expect(field.value).toBe(typed);
  });

  it('accepts the largest line of the contract', async () => {
    await add(`${'x'.repeat(200)}{Enter}999999,999{Enter}9.999.999.999,99`);

    expect(await sent()).toEqual([
      {
        kind: 'PART',
        description: 'x'.repeat(200),
        quantity: 999999.999,
        unitPrice: 9999999999.99,
      },
    ]);
  });

  it('stops at fifty lines', async () => {
    const button = screen.getByRole('button', { name: 'Adaugă piesă' });
    for (let count = 0; count < 51; count++) {
      fireEvent.click(button);
    }

    expect(await screen.findByText('Încap cel mult 50 de rânduri.')).toBeTruthy();
    // Looking for so many by their labels would take longer than a test may.
    expect(document.querySelectorAll('app-work-lines li')).toHaveLength(50);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('names every field on a phone, where there are no columns', async () => {
    usePhone();
    await press('Adaugă piesă');

    const label = within(line(1)).getByText('Descriere');
    await waitFor(() => {
      expect(label.classList.contains('visually-hidden')).toBe(false);
    });
  });
});
