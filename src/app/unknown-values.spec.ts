import { screen, waitFor } from '@testing-library/dom';
import { bodyOf, currentUser, nextRequest, refuse, sessionOf } from '../testing/api';
import { usePhone } from '../testing/media';
import { openApp, textOf } from '../testing/open-app';
import { CUSTOMER, NO_RECORDS, pageOf, PHOTO, RECORD, VEHICLE } from '../testing/records';

const RECORD_URL = '/api/v1/service-records/record-oil';
const FILES = '/api/v1/attachments';
/** A newer API may answer so, long after this app was installed (ADR 0020). */
const NEWER = {
  ...RECORD,
  status: 'ON_HOLD',
  lines: [{ ...RECORD.lines[0], kind: 'TRANSPORT' }],
};

describe('an app that is older than the API', () => {
  beforeEach(usePhone);

  it('shows a job with a status, a line and a photo of kinds that it does not know', async () => {
    await openApp('/service-records/record-oil', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORD_URL)).flush(NEWER);
    (await nextRequest('GET', FILES)).flush(pageOf([{ ...PHOTO, kind: 'DURING' }]));

    await waitFor(() => {
      const main = textOf(screen.getByRole('main'));
      expect(main).toContain('StareAltul');
      expect(main).toContain('Altul, 1,5 × 150,00 lei');
    });
    expect(await screen.findByRole('img', { name: /^Poza 1: Altul/ })).toBeTruthy();
  });

  it('sends back what it does not know, untouched', async () => {
    const user = await openApp('/service-records/record-oil/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORD_URL)).flush(NEWER);
    await user.type(await screen.findByLabelText('Ce s-a lucrat'), ', gata');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea' }));

    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      description: 'Schimb ulei și filtre, gata',
      status: 'ON_HOLD',
      lines: [{ kind: 'TRANSPORT' }],
    });
  });

  it('lets a change pass that meets an error without a text of its own', async () => {
    const user = await openApp('/service-records/record-oil/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORD_URL)).flush(NEWER);
    await user.click(await screen.findByRole('button', { name: 'Salvează lucrarea' }));
    refuse(await nextRequest('PUT', RECORD_URL), 409, 'SOMETHING_NEW');

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Ceva nu a mers. Încearcă din nou. Cod eroare: request-1',
    );
  });

  it('shows a car and a customer, and keeps the fuel of the car', async () => {
    const user = await openApp('/vehicles/vehicle-logan/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush({
      ...VEHICLE,
      fuel: 'HYDROGEN',
    });
    await user.click(await screen.findByRole('button', { name: 'Salvează mașina' }));
    const change = await nextRequest('PUT', '/api/v1/vehicles/vehicle-logan');
    expect(bodyOf(change)).toMatchObject({ fuel: 'HYDROGEN' });
    change.flush({ ...VEHICLE, fuel: 'HYDROGEN' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush({
      ...VEHICLE,
      fuel: 'HYDROGEN',
    });
    (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
    expect(textOf((await screen.findByText('Combustibil')).closest('div') ?? document.body)).toBe(
      'CombustibilAltul',
    );

    await user.click(screen.getByRole('link', { name: 'Ștefan Țurcanu' }));
    (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush({
      ...CUSTOMER,
      preferredChannel: 'POST',
    });
    expect(await screen.findByText('Altul')).toBeTruthy();
  });

  it('lets someone with a new role look, and change nothing', async () => {
    const user = { ...currentUser(), role: 'APPRENTICE' };
    await openApp('/account', { returning: true });
    (await nextRequest('POST', '/api/v1/auth/refresh')).flush({
      ...sessionOf(currentUser()),
      user,
    });

    expect((await screen.findAllByRole('definition')).map(textOf)).toContain('Altul');
    expect(screen.queryByRole('link', { name: 'Lucrări obișnuite' })).toBeNull();
  });
});
