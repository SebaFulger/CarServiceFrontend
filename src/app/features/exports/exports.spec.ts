import { screen, waitFor } from '@testing-library/dom';
import { nextRequest, queryOf } from '../../../testing/api';
import { errorFile, watchDownloads } from '../../../testing/downloads';
import { drawn, openApp, textOf } from '../../../testing/open-app';

const EXPORTS = '/api/v1/exports';

describe('Exports', () => {
  it.each([
    ['Descarcă clienții', 'customers', 'Clienti 2026-12-29.csv'],
    ['Descarcă mașinile', 'vehicles', 'Masini 2026-12-29.csv'],
    ['Descarcă lucrările', 'service-records', 'Lucrari 2026-12-29.csv'],
  ])('"%s" saves a file for a spreadsheet', async (button, path, name) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T22:30:00Z') });
    const saved = watchDownloads();
    const user = await openApp('/exports', { as: 'OWNER' });
    await user.click(await screen.findByRole('button', { name: button }));

    const request = await nextRequest('GET', `${EXPORTS}/${path}.csv`);
    expect(queryOf(request)).toEqual({ language: 'RO' });
    request.flush(new Blob(['\ufeffNume;Telefon']));

    await waitFor(() => {
      expect(saved.map((file) => file.name)).toEqual([name]);
    });
    vi.useRealTimers();
  });

  it('takes only the work of a period, and says when it is still too much', async () => {
    const user = await openApp('/exports', { as: 'OWNER' });
    await user.type(await screen.findByLabelText('De la'), '2026-01-01');
    await user.tab();
    await drawn();
    await user.type(screen.getByLabelText('Până la'), '2026-06-30');
    await user.tab();
    await drawn();
    await user.click(screen.getByRole('button', { name: 'Descarcă lucrările' }));

    const request = await nextRequest('GET', `${EXPORTS}/service-records.csv`);
    expect(queryOf(request)).toEqual({ from: '2026-01-01', to: '2026-06-30', language: 'RO' });
    request.flush(errorFile(400, 'EXPORT_TOO_LARGE'), { status: 400, statusText: 'Bad Request' });

    expect(textOf(await screen.findByRole('alert'))).toContain('Alege o perioadă mai scurtă.');
  });

  it.each(['MECHANIC', 'READ_ONLY'] as const)('is closed to %s', async (as) => {
    await openApp('/exports', { as });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });
});
