import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  closedElsewhere,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  sessionOf,
} from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, FOUND, RECORD, VEHICLE } from '../../../testing/records';
import { SearchResults } from '../../core/api/models';

const SEARCH = '/api/v1/search';
const NOTHING: SearchResults = { vehicles: [], customers: [], serviceRecords: [] };

describe('SearchEverything', () => {
  function box(): HTMLInputElement {
    return screen.getByRole<HTMLInputElement>('combobox', { name: 'Caută orice' });
  }

  async function open(at = '/account'): Promise<UserEvent> {
    const user = await openApp(at, { as: 'READ_ONLY' });
    await screen.findByRole('combobox', { name: 'Caută orice' });
    return user;
  }

  function status(): string {
    return textOf(box().closest('[role=search]')?.querySelector('[role=status]') ?? document.head);
  }

  it('finds vehicles, customers and work after a pause, and says where each comes from', async () => {
    const user = await open();
    await user.type(box(), ' ulei  ste');
    const search = await nextRequest('GET', SEARCH);
    expect(queryOf(search)).toEqual({ q: 'ulei ste' });
    search.flush(FOUND);

    const options = await screen.findAllByRole('option');
    expect(options.map(textOf)).toEqual([
      expect.stringMatching(/CJ 12 STF ?Dacia Logan MCVȘtefan Țurcanu$/),
      'Ștefan Țurcanu0744 118 203',
      expect.stringMatching(/CJ 12 STF ?Schimb ulei și filtre18 dec\. 2026$/),
    ]);
    expect(options.map((option) => option.getAttribute('href'))).toEqual([
      '/vehicles/vehicle-logan',
      '/customers/customer-stefan',
      '/service-records/record-oil',
    ]);
    const list = within(screen.getByRole('listbox'));
    expect(list.getAllByRole('group')).toHaveLength(3);
    expect(list.getByRole('group', { name: 'Clienți' })).toBeTruthy();
    expect(status()).toBe('3 rezultate. Alege cu săgețile.');
  });

  it('asks for nothing before there are two characters, and says so', async () => {
    const user = await open();
    await user.type(box(), 'u ');
    await new Promise((pause) => setTimeout(pause, 400));

    TestBed.inject(HttpTestingController).expectNone(({ url }) => url === SEARCH);
    expect(status()).toMatch(/^Scrie cel puțin două litere/);
    expect(box().getAttribute('aria-expanded')).toBe('false');
  });

  it('sends one request for what is typed in one go', async () => {
    const user = await open();
    await user.type(box(), 'logan');

    expect(queryOf(await nextRequest('GET', SEARCH))).toEqual({ q: 'logan' });
  });

  it('never shows the answer to an older search', async () => {
    const user = await open();
    await user.type(box(), 'lo');
    const older = await nextRequest('GET', SEARCH);
    await user.type(box(), 'gan');
    const newer = await nextRequest('GET', SEARCH);
    expect(queryOf(newer)).toEqual({ q: 'logan' });
    expect(older.cancelled).toBe(true);
    newer.flush(NOTHING);

    await waitFor(() => {
      expect(status()).toBe('Nu am găsit nimic. Încearcă mai puține litere.');
    });
  });

  it('keeps the last results until the next ones are here, but not for something too short', async () => {
    const user = await open();
    await user.type(box(), 'log');
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    await screen.findAllByRole('option');
    await user.type(box(), 'a');
    const next = await nextRequest('GET', SEARCH);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    next.flush(FOUND);

    await user.clear(box());
    await user.type(box(), 'l');
    await waitFor(() => {
      expect(screen.queryAllByRole('option')).toHaveLength(0);
    });
  });

  it('works with the keyboard alone, while the focus stays in the field', async () => {
    const user = await open();
    await user.type(box(), 'stefan');
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    const options = await screen.findAllByRole('option');
    expect(box().getAttribute('aria-expanded')).toBe('true');
    expect(box().getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);

    await user.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => {
      expect(box().getAttribute('aria-activedescendant')).toBe(options[1].id);
    });
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(box());
    await user.keyboard('{Enter}');

    (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush(CUSTOMER);
    expect(address()).toBe('/customers/customer-stefan');
    expect(screen.queryByRole('option')).toBeNull();
    expect(box().value).toBe('');
  });

  it('closes with Escape and when it is left, and opens again with what was found', async () => {
    const user = await open();
    await user.type(box(), 'log');
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    await screen.findAllByRole('option');

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('option')).toBeNull();
    });
    await user.click(box());
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    await user.click(screen.getByRole('main'));
    await waitFor(() => {
      expect(screen.queryByRole('option')).toBeNull();
    });
  });

  it('lets the button of a phone that leads back know whether Escape has closed anything', async () => {
    const user = await open();
    const press = () =>
      !box().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    await user.type(box(), 'log');
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    await screen.findAllByRole('option');

    expect(press()).toBe(true);
    expect(press()).toBe(false);
  });

  it('says why it failed, and tries again with a tap or with Enter', async () => {
    const user = await open();
    await user.type(box(), 'log');
    loseConnection(await nextRequest('GET', SEARCH));
    await waitFor(() => {
      expect(status()).toMatch(/Verifică internetul/);
    });
    await user.keyboard('{Enter}');
    loseConnection(await nextRequest('GET', SEARCH));

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    expect(await screen.findAllByRole('option')).toHaveLength(3);
  });

  it('leaves no trace of what was typed', async () => {
    const user = await open();
    await user.type(box(), 'turcanu');
    (await nextRequest('GET', SEARCH)).flush(FOUND);
    await user.click((await screen.findAllByRole('option'))[2]);
    (await nextRequest('GET', '/api/v1/service-records/record-oil')).flush(RECORD);
    await screen.findByText('vineri, 18 decembrie 2026');

    const traces = [
      address(),
      document.title,
      JSON.stringify(Object.entries(localStorage)),
      JSON.stringify(Object.entries(sessionStorage)),
      JSON.stringify(history.state),
    ];
    expect(traces.join(' ')).not.toMatch(/turcanu/);
  });

  describe('on a phone', () => {
    beforeEach(() => {
      usePhone();
    });

    it('has a page of its own, one tap away from every page of the menu', async () => {
      const user = await openApp('/vehicles', { as: 'MECHANIC' });
      await user.click(await screen.findByRole('link', { name: 'Caută orice' }));

      await screen.findByRole('heading', { level: 1, name: 'Caută' });
      expect(address()).toBe('/search');
      expect(screen.getByText(/Scrie cel puțin două litere/, { selector: '.note' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Caută orice' })).toBeNull();
    });

    it('finds the pages that the menu has no room for, also without a signal', async () => {
      const user = await openApp('/search', { as: 'OWNER' });
      await screen.findByRole('combobox', { name: 'Caută orice' });
      await user.type(box(), 'ECHIPA');
      loseConnection(await nextRequest('GET', SEARCH));

      const page = await screen.findByRole('option', { name: 'Echipă' });
      expect(page.getAttribute('href')).toBe('/team');
      expect(
        within(screen.getByRole('listbox')).getByRole('group', { name: 'Pagini' }),
      ).toBeTruthy();
      expect(await screen.findByRole('button', { name: 'Încearcă din nou' })).toBeTruthy();
    });

    it.each<[string, string[]]>([
      ['lucr', ['Lucrări obișnuite']],
      ['obis', ['Lucrări obișnuite']],
      ['sun', ['De sunat']],
      // It is the end of a word.
      ['nat', []],
      ['  de  SU ', ['De sunat']],
    ])('offers for "%s" the pages %o', async (typed, pages) => {
      const user = await openApp('/search', { as: 'OWNER' });
      await screen.findByRole('combobox', { name: 'Caută orice' });
      await user.type(box(), typed);
      (await nextRequest('GET', SEARCH)).flush(NOTHING);

      await waitFor(() => {
        expect(status()).toMatch(pages.length === 0 ? /^Nu am găsit nimic/ : /^1 rezultat\./);
      });
      expect(screen.queryAllByRole('option').map(textOf)).toEqual(pages);
    });

    it('never offers a page that has nothing to do with what is typed', async () => {
      await openApp('/search', { as: 'OWNER' });
      const search = await screen.findByRole('combobox', { name: 'Caută orice' });
      fireEvent.input(search, { target: { value: 'ulei' } });

      // Before the pause after which the server is asked.
      await waitFor(() => {
        expect(textOf(document.body)).toContain('Se caută');
      });
      expect(screen.queryAllByRole('option')).toHaveLength(0);
    });

    it('offers nobody a page that is not for them', async () => {
      const user = await open('/search');
      await user.type(box(), 'jurnal');
      (await nextRequest('GET', SEARCH)).flush(NOTHING);

      await waitFor(() => {
        expect(status()).toMatch(/^Nu am găsit nimic/);
      });
    });

    it('is not offered where someone has something else to do', async () => {
      await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
      (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);

      await screen.findByRole('heading', { name: 'Dacia Logan MCV' });
      expect(screen.queryByRole('link', { name: 'Caută orice' })).toBeNull();
    });

    it('still has the text and the results for whoever comes back, but not for the next person', async () => {
      const user = await open('/search');
      await user.type(box(), 'stefan');
      (await nextRequest('GET', SEARCH)).flush(FOUND);
      await user.click((await screen.findAllByRole('option'))[1]);
      (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush(CUSTOMER);
      await screen.findByRole('heading', { name: 'Ștefan Țurcanu' });

      await user.click(screen.getByRole('link', { name: 'Mașini' }));
      await user.click(await screen.findByRole('link', { name: 'Caută orice' }));
      await screen.findByRole('heading', { level: 1, name: 'Caută' });
      expect(box().value).toBe('stefan');
      expect(queryOf(await nextRequest('GET', SEARCH))).toEqual({ q: 'stefan' });

      new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));
      await user.type(await screen.findByLabelText('Email'), 'vlad@alt-atelier.test');
      await user.type(screen.getByLabelText('Parolă'), 'parola{Enter}');
      (await nextRequest('POST', '/api/v1/auth/login')).flush(sessionOf(currentUser()));
      await waitFor(() => {
        expect(address()).toBe('/search');
        expect(box().value).toBe('');
      });
    });
  });
});
