import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { CHANGE, FakeOutbox, NEW_JOB, WAITING_PHOTO } from '../../../testing/fake-outbox';
import { usePhone } from '../../../testing/media';
import { openApp, textOf } from '../../../testing/open-app';
import { FieldError, Role } from '../../core/api/models';
import { ProblemCode } from '../../core/api/problem';
import { OUTBOX, Waiting } from '../../core/device/outbox';

function stopped(entry: Waiting, code: ProblemCode, fieldErrors: FieldError[] = []): Waiting {
  return { ...entry, state: 'stopped', problem: { code, fieldErrors } };
}

describe('OutboxPage', () => {
  let outbox: FakeOutbox;

  async function open(entries: readonly Waiting[], as: Role = 'MECHANIC'): Promise<UserEvent> {
    usePhone();
    outbox = new FakeOutbox();
    outbox.entries.set(entries);
    TestBed.overrideProvider(OUTBOX, { useValue: outbox });
    const user = await openApp('/outbox', { as });
    await screen.findByRole('heading', { name: 'De trimis' });
    return user;
  }

  function offered(): string[] {
    const main = within(screen.getByRole('main'));
    return ['Corectează', 'Trimite din nou', 'Copiază textul', 'Șterge'].filter(
      (name) => main.queryByRole('button', { name }) ?? main.queryByRole('link', { name }),
    );
  }

  it('shows what waits, and what needs a person before the rest', async () => {
    await open([NEW_JOB, stopped(CHANGE, 'FORBIDDEN'), WAITING_PHOTO]);

    expect(screen.getAllByRole('heading', { level: 2 }).map(textOf)).toEqual([
      'Te așteaptă pe tine',
      'Pleacă automat',
    ]);
    const [first, second, third] = screen
      .getAllByRole('link', { name: /CJ 12 STF/ })
      .map((link) => [textOf(link), link.getAttribute('href')]);
    expect(first).toEqual([
      'CJ 12 STFModificare, 21 dec. 2026, 14:05Schimb ulei și filtre',
      '/service-records/record-oil',
    ]);
    expect(second[1]).toBe('/service-records/waiting-1');
    // The line on every page would lead back to this one.
    expect(screen.queryByRole('link', { name: 'Vezi' })).toBeNull();
    expect(third[0]).toContain('Poză sau document');
    expect(screen.getByText('Salvată pe telefon. Pleacă singură când ai semnal.')).toBeTruthy();
  });

  it('does not speak of a signal when photos cannot be sent although there is one', async () => {
    await open([NEW_JOB, { ...WAITING_PHOTO, isHeldUp: true }]);

    expect(
      screen.getByText(/^Pe telefon\. Acum nu se pot trimite poze și documente\./),
    ).toBeTruthy();
    expect(screen.getAllByText(/când ai semnal/)).toHaveLength(1);
  });

  it.each<[ProblemCode, Role, RegExp, string[]]>([
    [
      'MILEAGE_CONFLICT',
      'MECHANIC',
      /Corectează-l, sau roagă un proprietar/,
      ['Corectează', 'Copiază textul', 'Șterge'],
    ],
    [
      'MILEAGE_CONFLICT',
      'OWNER',
      /Corectează-l, sau scrie de ce este așa/,
      ['Corectează', 'Copiază textul', 'Șterge'],
    ],
    [
      'VALIDATION_FAILED',
      'MECHANIC',
      /Datele nu au fost acceptate/,
      ['Corectează', 'Copiază textul', 'Șterge'],
    ],
    ['FORBIDDEN', 'MECHANIC', /a fost facturată între timp/, ['Copiază textul', 'Șterge']],
    ['VEHICLE_NOT_FOUND', 'MECHANIC', /Mașina nu există/, ['Copiază textul', 'Șterge']],
    ['SERVICE_RECORD_NOT_FOUND', 'MECHANIC', /Lucrarea nu există/, ['Copiază textul', 'Șterge']],
    [
      'INTERNAL_ERROR',
      'MECHANIC',
      /Ceva nu a mers/,
      ['Trimite din nou', 'Copiază textul', 'Șterge'],
    ],
  ])('says about a job that met %s what a %s can do', async (code, role, text, ways) => {
    await open([stopped(CHANGE, code)], role);

    expect(textOf(screen.getByRole('alert'))).toMatch(text);
    expect(offered()).toEqual(ways);
  });

  it.each<[ProblemCode, RegExp]>([
    ['FILE_NOT_ACCEPTED', /Serverul nu a acceptat fișierul/],
    ['STORAGE_FULL', /Spațiul pentru fișiere e plin/],
  ])('lets a photo that met %s be sent again or deleted', async (code, text) => {
    const user = await open([stopped(WAITING_PHOTO, code)]);
    expect(textOf(screen.getByRole('alert'))).toMatch(text);
    expect(offered()).toEqual(['Trimite din nou', 'Șterge']);

    await user.click(screen.getByRole('button', { name: 'Trimite din nou' }));

    expect(outbox.retry).toHaveBeenCalledExactlyOnceWith('entry-photo');
  });

  it('leads to the form to correct a mistake', async () => {
    await open([stopped(NEW_JOB, 'VALIDATION_FAILED')]);

    expect(screen.getByRole('link', { name: 'Corectează' }).getAttribute('href')).toBe(
      '/service-records/waiting-1/edit',
    );
  });

  it('deletes only after a question that says what is lost', async () => {
    const user = await open([NEW_JOB]);
    await user.click(screen.getByRole('button', { name: 'Șterge' }));

    const question = await screen.findByRole('alertdialog', {
      name: 'Ștergi ce nu s-a trimis pentru CJ 12 STF?',
    });
    expect(question.textContent).toContain(
      '„Schimb plăcuțe față” nu este pe server și se pierde, împreună cu pozele',
    );
    expect(outbox.giveUp).not.toHaveBeenCalled();
    await user.click(within(question).getByRole('button', { name: 'Șterge' }));

    expect(await screen.findByRole('heading', { name: 'Nimic de trimis' })).toBeTruthy();
    expect(outbox.giveUp).toHaveBeenCalledExactlyOnceWith('entry-new');
  });

  it('says so when something has left while the question was open', async () => {
    const user = await open([NEW_JOB]);
    outbox.giveUp.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Șterge' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Șterge' }));

    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Nu s-a mai putut șterge: a ajuns deja sau tocmai se trimite.',
      );
    });
  });

  it('leaves alone what may have arrived already', async () => {
    await open([{ ...NEW_JOB, editable: false }]);

    expect(offered()).toEqual([]);
  });

  it('copies the text for someone who may not save it any more', async () => {
    const user = await open([stopped(CHANGE, 'FORBIDDEN')]);
    await user.click(screen.getByRole('button', { name: 'Copiază textul' }));

    expect(await screen.findByText('Textul a fost copiat.')).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe('Schimb ulei și filtre');
  });

  it('asks whose lines stay when two people have changed them', async () => {
    const oil = { kind: 'PART', description: 'Ulei 5W30', quantity: 5, unitPrice: 83 } as const;
    const filter = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 40 } as const;
    const user = await open([
      { ...CHANGE, state: 'stopped', lines: { mine: [oil, filter], theirs: [oil] } },
    ]);

    expect(screen.getByText(/Și tu, și altcineva ați schimbat manopera și piesele/)).toBeTruthy();
    const lines = within(screen.getByRole('main'))
      .getAllByRole('listitem')
      .map(textOf)
      .filter((text) => text.startsWith('Ulei') || text.startsWith('Filtru'));
    expect(lines).toEqual([
      'Ulei 5W30Piesă, 5 × 83,00 lei',
      'Filtrudoar aiciPiesă, 1 × 40,00 lei',
      'Ulei 5W30Piesă, 5 × 83,00 lei',
    ]);
    await user.click(screen.getByRole('button', { name: 'Păstrează-le pe cele de pe server' }));

    expect(outbox.chooseLines).toHaveBeenCalledExactlyOnceWith('entry-change', 'theirs');
  });

  it('sends at once if someone asks for it, and says what became of it', async () => {
    const user = await open([NEW_JOB]);
    outbox.sendAll.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Trimite acum' }));
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toMatch(/^Nu a plecat tot/);
    });

    await user.click(await screen.findByRole('button', { name: 'Trimite acum' }));

    expect(await screen.findByRole('heading', { name: 'Nimic de trimis' })).toBeTruthy();
  });

  it('says that somebody else has left something, without a name, and deletes it if asked', async () => {
    const user = await open([]);
    outbox.others.set(2);

    expect(
      await screen.findByText(
        'O altă persoană nu a trimis tot de pe acest telefon. Mai așteaptă 2 lucrări sau poze.',
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Șterge ce a rămas' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Șterge ce a rămas' }));

    await waitFor(() => {
      expect(screen.queryByText(/^O altă persoană/)).toBeNull();
    });
    expect(outbox.discardOthers).toHaveBeenCalledOnce();
  });
});

it('is no page in a browser', async () => {
  await openApp('/outbox', { as: 'MECHANIC' });

  expect(await screen.findByRole('heading', { name: 'Pagina nu există' })).toBeTruthy();
});
