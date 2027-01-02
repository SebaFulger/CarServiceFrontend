import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, Scroll } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { filter, firstValueFrom, ReplaySubject } from 'rxjs';
import { nextRequest } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';
import { pageOf, VEHICLE } from '../../../testing/records';

const VEHICLES = '/api/v1/vehicles';

describe('ScrollReturn', () => {
  it('opens a new page at the top and returns to the same place in a list', async () => {
    const scrolled = vi.spyOn(window, 'scrollTo');
    const height = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);
    const position = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));

    position.mockReturnValue(900);
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    await waitFor(() => {
      expect(scrolled).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));
    });

    height.mockReturnValue(0);
    position.mockReturnValue(0);
    await user.click(screen.getByRole('link', { name: 'Înapoi la Mașini' }));
    const list = await nextRequest('GET', VEHICLES);
    await waitFor(() => {
      expect(scrolled).toHaveBeenLastCalledWith({ left: 0, top: 900, behavior: 'instant' });
    });
    scrolled.mockClear();

    height.mockReturnValue(3000);
    list.flush(pageOf([VEHICLE]));

    await waitFor(() => {
      expect(scrolled).toHaveBeenCalledExactlyOnceWith({ top: 900, behavior: 'instant' });
    });
  });

  it('keeps the place in a form for someone who goes back and then stays', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Modifică mașina' }));
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    const model = await screen.findByLabelText('Model');
    await user.type(model, ' II');
    const focused = vi.spyOn(model, 'focus');
    const told = new ReplaySubject(1);
    TestBed.inject(Router)
      .events.pipe(filter((event) => event instanceof Scroll))
      .subscribe(told);
    const scrolled = vi.spyOn(window, 'scrollTo');

    TestBed.inject(Location).back();
    await user.click(await screen.findByRole('button', { name: 'Rămâi pe pagină' }));

    // The router says where to scroll once it has put back the address of the form.
    await firstValueFrom(told);
    expect(address()).toBe('/vehicles/vehicle-logan/edit');
    expect(scrolled).not.toHaveBeenCalled();
    // The field may be out of sight by now. Typing leads back to it, and not the end of the question.
    await waitFor(() => {
      expect(document.activeElement).toBe(model);
    });
    expect(focused).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it('goes to the top when the link of the open page is pressed', async () => {
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await screen.findByText('Dacia Logan MCV');
    const scrolled = vi.spyOn(window, 'scrollTo');

    await user.click(screen.getByRole('link', { name: 'Mașini' }));

    await waitFor(() => {
      expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });
  });
});
