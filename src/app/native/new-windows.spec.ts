import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { FakePhone } from '../../testing/fake-phone';

new FakePhone('ios');

describe('a page that a browser would open in a new tab', () => {
  async function click(href: string, target = '_blank') {
    const { NewWindows } = await import('./new-windows');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(NewWindows).start();
    document.body.innerHTML = `<a href="${href}" target="${target}"><span>o mașină</span></a>`;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('span')?.dispatchEvent(event);
    return { taken: event.defaultPrevented, navigate };
  }

  it('opens in place if it is ours', async () => {
    const { taken, navigate } = await click('/vehicles/vehicle-logan');
    expect(taken).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/vehicles/vehicle-logan');
  });

  it('is left to the browser of the phone if it is not', async () => {
    const { taken, navigate } = await click('https://files.test/photo');
    expect(taken).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
