import { screen, waitFor, within } from '@testing-library/dom';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { address, drawn, mistakeIn, openApp, textOf, typeAlong } from '../../../testing/open-app';
import { pageOf, TEMPLATE } from '../../../testing/records';
import ro from '../../../i18n/ro.json';
import { CreateJobTemplateRequest, JobTemplate } from '../../core/api/models';

const TEMPLATES = '/api/v1/job-templates';
const TEMPLATE_URL = `${TEMPLATES}/template-oil`;
const NONE = pageOf<JobTemplate>([]);

async function findToast(message: string): Promise<void> {
  await waitFor(() => {
    expect(document.querySelector('ion-toast')?.message).toBe(message);
  });
}

describe('JobTemplateList', () => {
  it('lists the usual jobs with what belongs to them', async () => {
    await openApp('/job-templates', { as: 'OWNER' });
    const list = await nextRequest('GET', TEMPLATES);
    expect(queryOf(list)).toEqual({ page: '0', size: '20' });
    list.flush(
      pageOf([
        TEMPLATE,
        { ...TEMPLATE, id: 'template-2', name: 'Spălat', lines: [], maintenance: {} },
      ]),
    );

    const [first, second] = await screen.findAllByRole('link', { name: /Schimb ulei|Spălat/ });
    expect(textOf(first)).toBe(
      'Schimb uleiSe reface la 10.000 km sau 12 luniManoperă ulei, Ulei motor (litri), Filtru ulei',
    );
    expect(first.getAttribute('href')).toBe('/job-templates/template-oil');
    expect(textOf(second)).toBe('SpălatFără rânduri');
    expect(screen.queryByRole('button', { name: 'Adaugă lucrările obișnuite' })).toBeNull();
  });

  it('gives a shop without any the usual ones, with texts that every client knows', async () => {
    const user = await openApp('/job-templates', { as: 'OWNER' });
    (await nextRequest('GET', TEMPLATES)).flush(NONE);
    await user.click(await screen.findByRole('button', { name: 'Adaugă lucrările obișnuite' }));

    const added: CreateJobTemplateRequest[] = [];
    for (let count = 0; count < 9; count++) {
      const create = await nextRequest('POST', TEMPLATES);
      added.push(bodyOf(create) as CreateJobTemplateRequest);
      create.flush(TEMPLATE);
    }
    (await nextRequest('GET', TEMPLATES)).flush(pageOf([TEMPLATE]));

    expect(added[0]).toEqual({
      name: ro.usual.oil,
      maintenance: { intervalKm: 10000, intervalMonths: 12 },
      lines: [
        { kind: 'LABOR', description: ro.usual.oilLabour, quantity: 1 },
        { kind: 'PART', description: ro.usual.oilPart, quantity: 5 },
        { kind: 'PART', description: ro.usual.oilFilter, quantity: 1 },
        { kind: 'PART', description: ro.usual.airFilter, quantity: 1 },
        { kind: 'PART', description: ro.usual.cabinFilter, quantity: 1 },
      ],
    });
    // Those that depend on wear never come back by themselves.
    expect(
      added.flatMap(({ name, maintenance }) => (maintenance ? [[name, maintenance]] : [])),
    ).toEqual([
      ['Schimb ulei și filtre', { intervalKm: 10000, intervalMonths: 12 }],
      ['Distribuție cu pompă de apă', { intervalKm: 60000, intervalMonths: 60 }],
      ['Schimb anvelope de sezon', { intervalMonths: 6 }],
      ['Încărcare aer condiționat', { intervalMonths: 24 }],
      ['Schimb lichid de frână', { intervalMonths: 24 }],
    ]);
    expect(new Set(added.map(({ name }) => name)).size).toBe(9);
    await findToast('Am adăugat 9 lucrări obișnuite.');
    expect(await screen.findByRole('link', { name: /Schimb ulei/ })).toBeTruthy();
  });

  it('goes on where it broke off, also when the answer to the last one got lost', async () => {
    const user = await openApp('/job-templates', { as: 'OWNER' });
    (await nextRequest('GET', TEMPLATES)).flush(NONE);
    await user.click(await screen.findByRole('button', { name: 'Adaugă lucrările obișnuite' }));
    (await nextRequest('POST', TEMPLATES)).flush(TEMPLATE);
    const lost = await nextRequest('POST', TEMPLATES);
    const { name } = bodyOf(lost) as CreateJobTemplateRequest;
    loseConnection(lost);
    (await nextRequest('GET', TEMPLATES)).flush(pageOf([TEMPLATE]));

    expect(textOf(await screen.findByRole('alert'))).toContain('Am adăugat 1 din 9.');
    await user.click(screen.getByRole('button', { name: 'Adaugă și restul' }));
    const again = await nextRequest('POST', TEMPLATES);
    expect(bodyOf(again)).toMatchObject({ name });
    refuse(again, 409, 'TEMPLATE_NAME_TAKEN', { fields: { name: 'TAKEN' } });

    const next = bodyOf(await nextRequest('POST', TEMPLATES)) as CreateJobTemplateRequest;
    expect(next.name).not.toBe(name);
  });

  it('says what went wrong and tries again', async () => {
    const user = await openApp('/job-templates', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', TEMPLATES));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', TEMPLATES)).flush(pageOf([TEMPLATE]));

    expect(await screen.findByRole('link', { name: /Schimb ulei/ })).toBeTruthy();
  });

  it.each(['MECHANIC', 'READ_ONLY'] as const)('is closed to %s', async (role) => {
    await openApp('/job-templates', { as: role });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Lucrări obișnuite' })).toBeNull();
  });
});

describe('JobTemplateForm', () => {
  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  async function openEdit() {
    const user = await openApp('/job-templates/template-oil', { as: 'OWNER' });
    (await nextRequest('GET', TEMPLATE_URL)).flush(TEMPLATE);
    await screen.findByLabelText('Nume');
    return user;
  }

  it('prepares a job, with prices only where there is one', async () => {
    const user = await openApp('/job-templates/new', { as: 'OWNER' });
    await user.type(await screen.findByLabelText('Nume'), ' Schimb  baterie');
    await user.click(screen.getByRole('button', { name: 'Adaugă manoperă' }));
    await drawn();
    await typeAlong(user, 'Montaj{Enter}0,5{Enter}{Enter}');
    await user.selectOptions(screen.getAllByLabelText('Fel')[1], 'Piesă');
    await user.click(screen.getAllByLabelText('Descriere')[1]);
    await typeAlong(user, 'Baterie{Enter}{Enter}420');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea obișnuită' }));

    const create = await nextRequest('POST', TEMPLATES);
    expect(bodyOf(create)).toEqual({
      name: 'Schimb baterie',
      maintenance: {},
      lines: [
        { kind: 'LABOR', description: 'Montaj', quantity: 0.5 },
        { kind: 'PART', description: 'Baterie', quantity: 1, unitPrice: 420 },
      ],
    });
    create.flush({ ...TEMPLATE, name: 'Schimb baterie' });

    (await nextRequest('GET', TEMPLATES)).flush(pageOf([TEMPLATE]));
    expect(address()).toBe('/job-templates');
    await findToast('„Schimb baterie” a fost salvată.');
  });

  it('shows what is there and sends the version with the changes', async () => {
    const user = await openEdit();
    expect(input(/Garanție/).value).toBe('6 luni');
    expect(screen.getAllByLabelText<HTMLInputElement>(/Preț/).map(({ value }) => value)).toEqual([
      '',
      '',
      '45,00',
    ]);

    await user.clear(input(/Garanție/));
    await user.click(screen.getByRole('button', { name: 'Șterge rândul 3' }));
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea obișnuită' }));

    expect(bodyOf(await nextRequest('PUT', TEMPLATE_URL))).toEqual({
      name: 'Schimb ulei',
      description: 'Schimb ulei și filtre',
      maintenance: { intervalKm: 10000, intervalMonths: 12 },
      lines: [
        { kind: 'LABOR', description: 'Manoperă ulei', quantity: 1 },
        { kind: 'PART', description: 'Ulei motor (litri)', quantity: 4.3 },
      ],
      version: 4,
    });
  });

  it('says after how much it comes back, and that an empty field means never', async () => {
    const user = await openEdit();
    const distance = input(/Kilometri/);
    const time = input(/Luni/);
    expect([distance.value, time.value]).toEqual(['10.000', '12']);
    await user.clear(distance);
    await user.type(distance, '15000');
    await user.clear(time);
    await user.tab();
    expect(distance.value).toBe('15.000');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea obișnuită' }));

    expect(bodyOf(await nextRequest('PUT', TEMPLATE_URL))).toMatchObject({
      maintenance: { intervalKm: 15000 },
    });
  });

  it.each([
    [/Kilometri/, ['500', '500.000'], ['499', '500.001', '10000 km'], 'intervalKm'],
    [/Luni/, ['1', '240'], ['0', '241', '1,5'], 'intervalMonths'],
  ])('knows the limits of the contract for %s', async (label, allowed, refused, field) => {
    const user = await openEdit();
    const typeAndLeave = async (value: string) => {
      await user.clear(input(label));
      await user.type(input(label), value);
      await user.tab();
      await drawn();
    };
    for (const value of refused) {
      await typeAndLeave(value);
      expect(mistakeIn(input(label)), value).toBeTruthy();
    }
    for (const value of allowed) {
      await typeAndLeave(value);
      expect(mistakeIn(input(label)), value).toBeUndefined();
    }
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea obișnuită' }));
    refuse(await nextRequest('PUT', TEMPLATE_URL), 400, 'VALIDATION_FAILED', {
      fields: { [`maintenance.${field}`]: 'OUT_OF_RANGE' },
    });
    await waitFor(() => {
      expect(mistakeIn(input(label))).toBeTruthy();
    });
  });

  it('says that the name is taken, next to it', async () => {
    const user = await openEdit();
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea obișnuită' }));
    refuse(await nextRequest('PUT', TEMPLATE_URL), 409, 'TEMPLATE_NAME_TAKEN', {
      fields: { name: 'TAKEN' },
    });

    await waitFor(() => {
      expect(mistakeIn(input('Nume'))).toBe('Ai deja o lucrare obișnuită cu acest nume.');
    });
  });

  it('is deleted after a question that says what stays', async () => {
    const user = await openEdit();
    await user.click(screen.getByRole('button', { name: 'Șterge lucrarea obișnuită' }));
    const question = await screen.findByRole('alertdialog', { name: 'Ștergi „Schimb ulei”?' });
    expect(textOf(question)).toContain(
      'Lucrările salvate cu ea rămân cum sunt, dar mașinile nu mai apar la rând pentru ea.',
    );
    await user.click(within(question).getByRole('button', { name: 'Șterge lucrarea obișnuită' }));
    (await nextRequest('DELETE', TEMPLATE_URL)).flush(null);

    (await nextRequest('GET', TEMPLATES)).flush(NONE);
    expect(address()).toBe('/job-templates');
    await findToast('„Schimb ulei” a fost ștearsă.');
  });

  it('says so when it is gone', async () => {
    await openApp('/job-templates/template-oil', { as: 'OWNER' });
    refuse(await nextRequest('GET', TEMPLATE_URL), 404, 'JOB_TEMPLATE_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toContain('Lucrarea obișnuită nu există');
  });
});
