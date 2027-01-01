import { TestBed } from '@angular/core/testing';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';

const phone = new FakePhone('android');

describe('what a page writes down before the phone stops the app', () => {
  beforeEach(() => {
    phone.reset();
  });

  async function open() {
    const { PhonePageMemory } = await import('./phone-page-memory');
    TestBed.resetTestingModule();
    const memory = TestBed.inject(PhonePageMemory);
    await memory.open('user-vlad', new AbortController().signal);
    return memory;
  }

  const files = () =>
    phone.called('writeFile').filter(({ path }) => String(path).includes('page-job'));
  const until = (count: number) =>
    eventually(() => {
      expect(files()).toHaveLength(count);
    });

  it('hears of it before Android has stopped the app', async () => {
    const memory = await open();
    const left = vi.fn();
    memory.leaving.subscribe(left);

    await eventually(() => {
      phone.tell('pause');
      expect(left).toHaveBeenCalled();
    });
  });

  it('is there after a start', async () => {
    const memory = await open();
    memory.write('job', { text: 'Schimb ul' });
    await until(1);

    expect((await open()).left()).toEqual({ job: { text: 'Schimb ul' } });
  });

  /** Every question of the system on top of the app looks as if the person left. */
  it('writes only what is new', async () => {
    const memory = await open();
    memory.write('job', { text: 'Schimb' });
    memory.write('job', { text: 'Schimb' });
    memory.write('job', { text: 'Schimb ulei' });
    await until(2);

    memory.write('job');
    memory.write('job', { text: 'Schimb ulei' });
    await until(3);
  });

  it('tries again with the same text when the phone had no room for it', async () => {
    const memory = await open();
    phone.beforeWriting = () => Promise.reject(new Error('ENOSPC'));
    memory.write('job', { text: 'Schimb' });
    await until(1);
    phone.beforeWriting = () => Promise.resolve();
    await eventually(() => {
      memory.write('job', { text: 'Schimb' });
      expect(files()).toHaveLength(2);
    });

    expect((await open()).left()).toEqual({ job: { text: 'Schimb' } });
  });

  it('forgets a text from before this start', async () => {
    (await open()).write('job', { text: 'Schimb' });
    await until(1);
    const memory = await open();
    memory.write('job');

    await eventually(async () => {
      expect((await open()).left()).toEqual({});
    });
  });
});
