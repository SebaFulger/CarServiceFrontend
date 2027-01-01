import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { valuesOf } from '../../../testing/files';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { LOG_ENTRY, pageOf, TEAM, VEHICLE } from '../../../testing/records';
import { AuditChange, AuditEntry, AuditField } from '../../core/api/models';

const LOG = '/api/v1/audit-log';
const USERS = '/api/v1/users';

describe('AuditLog', () => {
  /** Opens the log with these entries, for an owner whose team is known. */
  async function open(entries: readonly AuditEntry[], at = '/audit-log') {
    const user = await openApp(at, { as: 'OWNER' });
    (await nextRequest('GET', USERS)).flush(TEAM);
    const request = await nextRequest('GET', LOG);
    request.flush(pageOf(entries));
    return { user, request };
  }

  /** What the only entry says happened. */
  async function told(entry: Partial<AuditEntry>): Promise<string> {
    await open([{ ...LOG_ENTRY, changes: [], ...entry }]);
    const [, row] = await screen.findAllByRole('row');
    const [, who, what] = within(row).getAllByRole('cell');
    const details = within(what).queryAllByRole('listitem').map(textOf);
    const deed = textOf(what).replace(details.join(''), '');
    return [textOf(who), deed, ...details].join(' ');
  }

  it('says when, who and what, with values where the log has them', async () => {
    const { request } = await open([LOG_ENTRY]);
    expect(queryOf(request)).toEqual({ page: '0', size: '20' });

    const [, row] = await screen.findAllByRole('row');
    const [when, who, what] = within(row).getAllByRole('cell');
    expect(textOf(when)).toBe('22 dec. 2026, 00:30');
    expect(textOf(who)).toBe('Vlad Stănescu');
    expect(textOf(what.querySelector('a') ?? what)).toBe('a modificat o lucrare');
    expect(within(what).getAllByRole('listitem').map(textOf)).toEqual([
      'kilometrajul: 142.300 km → 142.380 km',
      'totalul: 600,00 lei → 640,50 lei',
      'mecanicul: Mihai Rusu → Un coleg',
      's-au schimbat: ce s-a lucrat',
    ]);
  });

  it.each<[string, Partial<AuditEntry>]>([
    ['Vlad Stănescu și-a modificat datele', { subject: 'USER', subjectId: 'user-vlad' }],
    ['Vlad Stănescu a modificat datele unui coleg', { subject: 'USER', subjectId: 'user-mihai' }],
    ['Vlad Stănescu și-a creat contul', { action: 'CREATED', subject: 'USER' }],
    ['Vlad Stănescu a scos un coleg din echipă', { action: 'DELETED', subject: 'USER' }],
    [
      'Vlad Stănescu a șters definitiv datele unui client',
      { action: 'ERASED', subject: 'CUSTOMER' },
    ],
    ['Vlad Stănescu a descărcat datele unui client', { action: 'EXPORTED', subject: 'CUSTOMER' }],
    ['Vlad Stănescu a închis contul service-ului', { action: 'CLOSED', subject: 'SHOP' }],
    ['Vlad Stănescu a intrat în cont', { action: 'SIGNED_IN', subject: 'USER' }],
    [
      'Administratorul CarService a suspendat accesul service-ului Motiv: Factură neplătită',
      {
        actor: 'PLATFORM_ADMIN',
        user: undefined,
        action: 'SUSPENDED',
        subject: 'SHOP',
        reason: 'Factură neplătită',
      },
    ],
    [
      'Administratorul CarService a oprit mesajele service-ului către clienți Motiv: Scrie unor străini',
      {
        actor: 'PLATFORM_ADMIN',
        user: undefined,
        action: 'MESSAGES_BLOCKED',
        subject: 'SHOP',
        reason: 'Scrie unor străini',
      },
    ],
    [
      'Vlad Stănescu a modificat o mașină la câți kilometri se reface: necompletat → 15.000 km la câte luni se reface: 12 luni → 24 de luni ziua în care s-a făcut: necompletat → 20 dec. 2026 kilometrajul de atunci: necompletat → 141.000 km s-au schimbat: lucrarea obișnuită',
      {
        subject: 'VEHICLE',
        changes: [
          { field: 'jobTemplateId', after: '49ffe8bd-4025-2f55-0120-5bdae813853d' },
          { field: 'intervalKm', after: '15000' },
          { field: 'intervalMonths', before: '12', after: '24' },
          { field: 'doneOn', after: '2026-12-20' },
          { field: 'doneKm', after: '141000' },
        ],
      },
    ],
    [
      'Clientul și-a modificat datele SMS despre mașină: da → nu',
      {
        actor: 'CUSTOMER',
        user: undefined,
        subject: 'CUSTOMER',
        subjectId: 'customer-stefan',
        changes: [{ field: 'smsConsent', before: 'true', after: 'false' }],
      },
    ],
    ['Vlad Stănescu a făcut o programare', { action: 'CREATED', subject: 'APPOINTMENT' }],
    ['Vlad Stănescu a modificat o programare', { subject: 'APPOINTMENT' }],
    ['Vlad Stănescu a șters o programare', { action: 'DELETED', subject: 'APPOINTMENT' }],
    [
      'Vlad Stănescu a adăugat o lucrare data: 18 dec. 2026 totalul: 640,50 lei',
      {
        action: 'CREATED',
        changes: [
          { field: 'serviceDate', after: '2026-12-18' },
          { field: 'description' },
          { field: 'total', after: '640.50' },
        ],
      },
    ],
    [
      'Vlad Stănescu a modificat datele unui coleg rolul: Mecanic → Proprietar contul: Activ → Dezactivat',
      {
        subject: 'USER',
        subjectId: 'user-mihai',
        changes: [
          { field: 'role', before: 'MECHANIC', after: 'OWNER' },
          { field: 'active', before: 'true', after: 'false' },
        ],
      },
    ],
    [
      'Vlad Stănescu a modificat datele service-ului tariful pe oră: necompletat → 150,00 lei limba: Română → English s-au schimbat: telefonul și alte date',
      {
        subject: 'SHOP',
        changes: [
          { field: 'labourRate', after: '150.00' },
          { field: 'language', before: 'RO', after: 'EN' },
          { field: 'phone' },
          // What only a newer API logs.
          { field: 'openingDays' as AuditField },
          { field: 'motto' as AuditField },
        ],
      },
    ],
    [
      'Vlad Stănescu a modificat o programare ziua: 12 ian. 2027 → 13 ian. 2027 ora de început: 10:00 → 11:30 mecanicul: necompletat → Vlad Stănescu starea: Cerută → Confirmată s-au schimbat: numele și telefonul',
      {
        subject: 'APPOINTMENT',
        changes: [
          { field: 'day', before: '2027-01-12', after: '2027-01-13' },
          { field: 'startTime', before: '10:00', after: '11:30' },
          { field: 'mechanicId', after: 'user-vlad' },
          { field: 'status', before: 'REQUESTED', after: 'CONFIRMED' },
          { field: 'contactName' },
          { field: 'contactPhone' },
        ],
      },
    ],
    [
      'Vlad Stănescu a notat zile libere mecanicul: Vlad Stănescu prima zi liberă: 12 ian. 2027 ultima zi liberă: 14 ian. 2027',
      {
        action: 'CREATED',
        subject: 'APPOINTMENT',
        changes: [
          { field: 'mechanicId', after: 'user-vlad' },
          { field: 'fromDay', after: '2027-01-12' },
          { field: 'toDay', after: '2027-01-14' },
        ],
      },
    ],
    [
      'Vlad Stănescu a modificat datele unui client SMS despre mașină: nu → da s-au schimbat: telefonul, notele și cum vrea să fie contactat',
      {
        subject: 'CUSTOMER',
        subjectId: 'customer-stefan',
        changes: [
          { field: 'smsConsent', before: 'false', after: 'true' },
          { field: 'phone' },
          { field: 'notes' },
          { field: 'preferredChannel' },
        ],
      },
    ],
    [
      'Vlad Stănescu a salvat un kilometraj care nu se potrivea cu istoricul kilometrajul: 142.380 km → 98.000 km s-au schimbat: notele Motiv: Bord schimbat',
      {
        action: 'MILEAGE_OVERRIDDEN',
        subject: 'VEHICLE',
        changes: [{ field: 'mileageKm', before: '142380', after: '98000' }, { field: 'notes' }],
        reason: 'Bord schimbat',
      },
    ],
    [
      'Vlad Stănescu a adăugat o mașină ITP-ul: 18 dec. 2027',
      {
        action: 'CREATED',
        subject: 'VEHICLE',
        changes: [
          { field: 'inspectionExpiresOn', after: '2027-12-18' },
          { field: 'customerId', after: 'customer-stefan' },
        ],
      },
    ],
    [
      'Vlad Stănescu a trecut o mașină la alt proprietar',
      {
        action: 'CUSTOMER_CHANGED',
        subject: 'VEHICLE',
        changes: [{ field: 'customerId', before: 'customer-stefan', after: 'customer-ion' }],
      },
    ],
    [
      'Vlad Stănescu a corectat proprietarul unei mașini',
      {
        action: 'CUSTOMER_CORRECTED',
        subject: 'VEHICLE',
        changes: [{ field: 'customerId', before: 'customer-stefan', after: 'customer-ion' }],
      },
    ],
    [
      'Vlad Stănescu a salvat un kilometraj care nu se potrivea cu istoricul data: 29 dec. 2026 kilometrajul: 12.000 km Motiv: Bord schimbat',
      {
        action: 'MILEAGE_OVERRIDDEN',
        changes: [
          { field: 'serviceDate', after: '2026-12-29' },
          { field: 'mileageKm', after: '12000' },
          { field: 'description' },
        ],
        reason: 'Bord schimbat',
      },
    ],
    [
      'Vlad Stănescu a modificat o lucrare starea: În lucru → Gata numărul de rânduri: 2 → 3 s-au schimbat: garanția',
      {
        changes: [
          { field: 'status', before: 'IN_PROGRESS', after: 'DONE' },
          { field: 'lines', before: '2', after: '3' },
          { field: 'warrantyNote' },
        ],
      },
    ],
    [
      'Vlad Stănescu a adăugat o lucrare obișnuită numărul de rânduri: 5',
      {
        action: 'CREATED',
        subject: 'JOB_TEMPLATE',
        changes: [{ field: 'name' }, { field: 'lines', after: '5' }],
      },
    ],
    [
      'Vlad Stănescu a modificat o lucrare obișnuită',
      { action: 'UPDATED', subject: 'JOB_TEMPLATE' },
    ],
    ['Vlad Stănescu a șters o lucrare obișnuită', { action: 'DELETED', subject: 'JOB_TEMPLATE' }],
    [
      'Vlad Stănescu a adăugat un fișier tipul: Înainte felul fișierului: poză mărimea: 640 kB',
      {
        action: 'CREATED',
        subject: 'ATTACHMENT',
        subjectId: 'photo-pads',
        changes: [
          { field: 'vehicleId', after: 'vehicle-logan' },
          { field: 'serviceRecordId', after: 'record-oil' },
          { field: 'kind', after: 'BEFORE' },
          { field: 'fileName' },
          { field: 'contentType', after: 'image/jpeg' },
          { field: 'sizeBytes', after: '640000' },
        ],
      },
    ],
    [
      'Vlad Stănescu a șters un fișier felul fișierului: PDF',
      {
        action: 'DELETED',
        subject: 'ATTACHMENT',
        changes: [{ field: 'contentType', before: 'application/pdf' }],
      },
    ],
    [
      'Vlad Stănescu a făcut un link pentru client data expirării: 19 ian. 2027',
      {
        action: 'CREATED',
        subject: 'SHARE_LINK',
        subjectId: 'link-1',
        changes: [
          { field: 'vehicleId', after: 'vehicle-logan' },
          { field: 'expiresAt', after: '2027-01-19T08:00:00Z' },
        ],
      },
    ],
    [
      'Vlad Stănescu a oprit un link pentru client',
      { action: 'DELETED', subject: 'SHARE_LINK', subjectId: 'link-1' },
    ],
    [
      'Vlad Stănescu a descărcat lista clienților',
      { action: 'EXPORTED', subject: 'SHOP', changes: [{ field: 'kind', after: 'CUSTOMERS' }] },
    ],
    [
      'Vlad Stănescu a descărcat lista mașinilor',
      { action: 'EXPORTED', subject: 'SHOP', changes: [{ field: 'kind', after: 'VEHICLES' }] },
    ],
    [
      'Vlad Stănescu a descărcat lista lucrărilor',
      {
        action: 'EXPORTED',
        subject: 'SHOP',
        changes: [{ field: 'kind', after: 'SERVICE_RECORDS' }],
      },
    ],
    [
      'Vlad Stănescu a modificat o lucrare totalul: 600,00 lei → 640,00 lei s-au schimbat: manopera și piesele',
      {
        changes: [
          { field: 'lines', before: '2', after: '2' },
          { field: 'total', before: '600.00', after: '640.00' },
        ],
      },
    ],
    [
      'Vlad Stănescu a modificat datele service-ului s-au schimbat: sigla',
      { subject: 'SHOP', changes: [{ field: 'logo' }] },
    ],
    [
      'Vlad Stănescu a modificat datele service-ului mesajele către clienți: necompletat → Programări și Rovinietă',
      { subject: 'SHOP', changes: [{ field: 'notices', after: 'APPOINTMENT, ROAD_TAX' }] },
    ],
    // What only a newer API sends.
    [
      'Vlad Stănescu a modificat ceva',
      { action: 'PAINTED' as 'UPDATED', subject: 'WALL' as 'SHOP', subjectId: 'wall-1' },
    ],
  ])('says "%s"', async (text, entry) => {
    expect(await told(entry)).toBe(text);
  });

  it.each([
    ['ro', 'alte date'],
    ['en', 'other details'],
  ] as const)('has a word for every field of the contract in %s', async (language, other) => {
    const fields = (await valuesOf('AuditField')) as AuditField[];
    await openApp('/audit-log', { as: 'OWNER', language });
    (await nextRequest('GET', LOG)).flush(
      pageOf(
        fields.map((field) => ({ ...LOG_ENTRY, id: field, changes: [{ field }] as AuditChange[] })),
      ),
    );

    const [, ...rows] = await screen.findAllByRole('row');
    const words = rows.map((row) => textOf(within(row).getByRole('listitem')));
    expect(words).toHaveLength(fields.length);
    expect(fields.filter((_field, index) => words[index].endsWith(`: ${other}`))).toEqual([]);
    expect(words.filter((word) => /[{}]|log\./.test(word))).toEqual([]);
  });

  it('leads to what was changed, but not to what was deleted', async () => {
    const vehicle = { subject: 'VEHICLE', subjectId: 'vehicle-logan' } as const;
    await open([
      { ...LOG_ENTRY, ...vehicle, id: 'entry-2', action: 'DELETED' },
      { ...LOG_ENTRY, ...vehicle, action: 'CREATED' },
    ]);

    const added = await screen.findByRole('link', { name: 'a adăugat o mașină' });
    expect(added.getAttribute('href')).toBe('/vehicles/vehicle-logan');
    expect(screen.getByText('a șters o mașină').closest('a')).toBeNull();
  });

  it('leads from a file to the job or the vehicle that it is, or was, with', async () => {
    const file = { subject: 'ATTACHMENT', subjectId: 'photo-pads' } as const;
    const vehicleId = 'vehicle-logan';
    await open([
      {
        ...LOG_ENTRY,
        ...file,
        action: 'DELETED',
        changes: [
          { field: 'vehicleId', before: vehicleId },
          { field: 'serviceRecordId', before: 'record-oil' },
        ],
      },
      {
        ...LOG_ENTRY,
        ...file,
        id: 'entry-2',
        action: 'CREATED',
        changes: [{ field: 'vehicleId', after: vehicleId }],
      },
    ]);

    const deleted = await screen.findByRole('link', { name: 'a șters un fișier' });
    expect(deleted.getAttribute('href')).toBe('/service-records/record-oil');
    const added = screen.getByRole('link', { name: 'a adăugat un fișier' });
    expect(added.getAttribute('href')).toBe('/vehicles/vehicle-logan');
  });

  it('does not lead from what people do to their own account', async () => {
    await open([{ ...LOG_ENTRY, action: 'SIGNED_IN', subject: 'USER', subjectId: 'user-vlad' }]);

    expect((await screen.findByText('a intrat în cont')).closest('a')).toBeNull();
  });

  it('looks for a person, a kind of change and a period', async () => {
    const { user } = await open([LOG_ENTRY], '/audit-log?from=2026-12-01&page=2');

    await screen.findByRole('option', { name: 'Mihai Rusu (dezactivat)' });
    await user.selectOptions(screen.getByLabelText('Cine'), 'user-mihai');
    (await nextRequest('GET', LOG)).flush(pageOf([LOG_ENTRY]));
    await user.selectOptions(screen.getByLabelText('Ce s-a întâmplat'), 'DELETED');

    const request = await nextRequest('GET', LOG);
    expect(queryOf(request)).toEqual({
      from: '2026-12-01',
      userId: 'user-mihai',
      action: 'DELETED',
      page: '0',
      size: '20',
    });
    expect(address()).toBe('/audit-log?from=2026-12-01&userId=user-mihai&action=DELETED');

    request.flush(pageOf<AuditEntry>([]));
    expect(await screen.findByText('Nimic nu se potrivește')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Arată tot jurnalul' }));
    expect(queryOf(await nextRequest('GET', LOG))).toEqual({ page: '0', size: '20' });
  });

  it('does not send what someone has written into the address and the API would refuse', async () => {
    const { request } = await open([], '/audit-log?action=PAINTED&from=2026-02-31');

    expect(queryOf(request)).toEqual({ page: '0', size: '20' });
    expect(await screen.findByText('Nimic încă')).toBeTruthy();
  });

  it('opens from a car with only what happened to it, and leads back there', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Jurnalul fișei' }));

    const request = await nextRequest('GET', LOG);
    expect(queryOf(request)).toMatchObject({ subjectId: 'vehicle-logan' });
    request.flush(pageOf([{ ...LOG_ENTRY, subject: 'VEHICLE', subjectId: 'vehicle-logan' }]));

    expect(await screen.findByText('Vezi jurnalul unei singure fișe.')).toBeTruthy();
    const back = await screen.findByRole('link', { name: 'Înapoi la Fișa mașinii' });
    expect(back.getAttribute('href')).toBe('/vehicles/vehicle-logan');
  });

  it('says what went wrong and tries again', async () => {
    const user = await openApp('/audit-log', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', LOG));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', LOG)).flush(pageOf([LOG_ENTRY]));

    expect(await screen.findByRole('link', { name: 'a modificat o lucrare' })).toBeTruthy();
  });

  it('is a list on a phone, with its filters behind a button', async () => {
    usePhone();
    const { user } = await open([LOG_ENTRY]);

    await screen.findByText('Vlad Stănescu');
    const [, , , , , entry] = screen.getAllByRole('listitem');
    expect(textOf(entry)).toMatch(/^22 dec\. 2026, 00:30 Vlad Stănescu a modificat o lucrare/);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByLabelText('Cine')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Filtrează' }));
    expect(await screen.findByLabelText('Cine')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Înapoi la Cont' })).toBeTruthy();
  });

  it.each(['MECHANIC', 'READ_ONLY'] as const)('is closed to %s', async (role) => {
    await openApp('/audit-log', { as: role });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Jurnal' })).toBeNull();
    });
  });
});
