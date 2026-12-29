import { TestRequest } from '@angular/common/http/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, refuse } from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { VEHICLE } from '../../../testing/records';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';

describe('leaving a form while it is being saved', () => {
  let user: UserEvent;

  /** Sends the form for a car and presses "Cont" before the answer has come. */
  async function headForAccount(): Promise<{ save: TestRequest; question: HTMLElement }> {
    user = await openApp('/vehicles/vehicle-logan/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Model'), ' II');
    await user.click(screen.getByRole('button', { name: 'Salvează mașina' }));
    const save = await nextRequest('PUT', VEHICLE_URL);
    await user.click(screen.getByRole('link', { name: /^Cont/ }));
    return { save, question: await screen.findByRole('alertdialog') };
  }

  async function expectMessage(text: string): Promise<void> {
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(text);
    });
  }

  it('asks whether to go before it is saved, and does not say that the text is lost', async () => {
    const { question } = await headForAccount();

    expect(textOf(question)).toContain('Se salvează încă. Pleci?');
    expect(textOf(question)).not.toContain('se pierde');
  });

  it('says that the car was saved to someone who has left', async () => {
    const { save, question } = await headForAccount();
    await user.click(within(question).getByRole('button', { name: 'Pleacă' }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });

    save.flush(VEHICLE);

    await expectMessage('Mașina CJ 12 STF a fost salvată.');
    expect(address()).toBe('/account');
  });

  it('goes on to where the person was heading if it is saved while the question is open', async () => {
    const { save } = await headForAccount();

    save.flush(VEHICLE);

    await screen.findByRole('heading', { level: 1, name: 'Cont' });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    await expectMessage('Mașina CJ 12 STF a fost salvată.');
    expect(address()).toBe('/account');
  });

  it('stays and says why if it is refused while the question is open', async () => {
    const { save } = await headForAccount();

    refuse(save, 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(address()).toBe('/vehicles/vehicle-logan/edit');
    expect(screen.getByLabelText<HTMLInputElement>('Model').value).toBe('Logan MCV II');
  });

  it.each([
    {
      failure: 'refused',
      fail: (save: TestRequest) => {
        refuse(save, 409, 'STALE_VERSION');
      },
    },
    { failure: 'lost', fail: loseConnection },
  ])('tells someone who has left that the save was $failure', async ({ fail }) => {
    const { save, question } = await headForAccount();
    await user.click(within(question).getByRole('button', { name: 'Pleacă' }));
    await screen.findByRole('heading', { level: 1, name: 'Cont' });

    fail(save);

    await expectMessage(
      'Salvarea de adineauri nu a reușit. Deschide din nou pagina și verifică ce s-a păstrat.',
    );
  });
});
