import { screen, waitFor, within } from '@testing-library/dom';
import { closedElsewhere } from '../../../../testing/api';
import { FakeResizeObserver } from '../../../../testing/fake-resize-observer';
import { usePhone } from '../../../../testing/media';
import { address, openApp, textOf } from '../../../../testing/open-app';
import { Role } from '../../api/models';

describe('Shell', () => {
  async function menu(role: Role): Promise<string[]> {
    await openApp('/no-access', { as: role });
    const navigation = await screen.findByRole('navigation', { name: 'Meniu principal' });
    return within(navigation).getAllByRole('link').map(textOf);
  }

  it('offers the team only to an owner', async () => {
    expect(await menu('OWNER')).toEqual([
      'Azi',
      'Calendar',
      'Mașini',
      'Lucrări',
      'Clienți',
      'De sunat',
      'Rapoarte',
      'Lucrări obișnuite',
      'Echipă',
      'Jurnal',
      'Date service',
      'Cont Ioana Șerban Proprietar',
    ]);
  });

  it.each<[Role, string, string[]]>([
    ['MECHANIC', 'Mecanic', []],
    ['READ_ONLY', 'Doar vizualizare', ['Rapoarte']],
  ])('has for %s only what the role allows', async (role, name, reports) => {
    expect(await menu(role)).toEqual([
      'Azi',
      'Calendar',
      'Mașini',
      'Lucrări',
      'Clienți',
      'De sunat',
      ...reports,
      'Date service',
      `Cont Ioana Șerban ${name}`,
    ]);
  });

  it('has five places on a phone, for an owner as for everyone', async () => {
    usePhone();

    expect(await menu('OWNER')).toEqual(['Azi', 'Calendar', 'Mașini', 'Lucrări', 'Cont']);
  });

  it('puts the button of a page on top of the navigation, however high enlarged text makes it', async () => {
    usePhone();
    await openApp('/no-access', { as: 'OWNER' });
    const navigation = await screen.findByRole('navigation', { name: 'Meniu principal' });
    vi.spyOn(navigation, 'clientHeight', 'get').mockReturnValue(118);

    FakeResizeObserver.resize(navigation);

    // jsdom does not hand such a value down to the page, as browsers do.
    expect(navigation.parentElement?.style.getPropertyValue('--tabs-height')).toBe('118px');
  });

  it('names the shop', async () => {
    await openApp('/no-access', { as: 'OWNER' });

    expect(await screen.findByText('Atelier Nord')).toBeTruthy();
    expect(screen.getByText('Cluj-Napoca')).toBeTruthy();
  });

  it('lets a keyboard user skip the menu', async () => {
    const user = await openApp('/no-access', { as: 'OWNER' });
    const skip = await screen.findByRole('button', { name: 'Sari la conținut' });

    await user.tab();
    expect(document.activeElement).toBe(skip);
    await user.keyboard('{Enter}');

    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('leaves when another tab signs out', async () => {
    await openApp('/no-access', { as: 'OWNER' });
    await screen.findByRole('heading', { name: 'Nu ai acces aici' });

    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('signed-out'));

    await waitFor(() => {
      expect(address()).toBe('/sign-in');
    });
  });
});
