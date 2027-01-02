import { TestBed } from '@angular/core/testing';
import { FakePhone } from '../../testing/fake-phone';

const phone = new FakePhone('ios');

describe('files on a phone', () => {
  beforeEach(() => {
    phone.reset();
  });

  const files = () => import('./phone-files');
  const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

  it('go to the sheet of the system', async () => {
    const saver = TestBed.inject((await files()).PhoneFileSaver);

    expect(await saver.save(pdf, 'Istoric CJ12STF.pdf')).toBe(true);
    expect(phone.files.get('CACHE/shared/Istoric CJ12STF.pdf')?.['data']).toBe(btoa('%PDF-1.7'));
    expect(phone.called('share')).toEqual([
      { files: ['file:///CACHE/shared/Istoric CJ12STF.pdf'] },
    ]);
  });

  it('say so when the sheet was closed', async () => {
    phone.shareIsClosed = true;
    const saver = TestBed.inject((await files()).PhoneFileSaver);

    expect(await saver.save(pdf, 'a.pdf')).toBe(false);
  });

  it('do not pile up, and never leave their folder', async () => {
    const saver = TestBed.inject((await files()).PhoneFileSaver);
    await saver.save(pdf, 'a.pdf');
    await saver.save(pdf, '../../b.pdf');

    expect([...phone.files.keys()]).toEqual(['CACHE/shared/..-..-b.pdf']);
  });

  it('are passed on as a link where a link is meant', async () => {
    const sharer = TestBed.inject((await files()).PhoneLinkSharer);
    const link = { title: 'Istoric CJ12STF', url: 'https://carservice.test/s#token-1' };

    expect(sharer.available).toBe(true);
    expect(await sharer.share(link)).toBe('shared');
    expect(phone.called('share')).toEqual([link]);
  });
});
