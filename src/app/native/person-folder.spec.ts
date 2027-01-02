import { FakePhone } from '../../testing/fake-phone';

const phone = new FakePhone('android');

describe('PersonFolder', () => {
  beforeEach(() => {
    phone.reset();
  });

  async function open(secret?: string) {
    const { PersonFolder } = await import('./person-folder');
    const key = secret ?? (await PersonFolder.newSecret());
    return { key, folder: await PersonFolder.open('user-ioana', key), PersonFolder };
  }

  const paths = () => [...phone.files.keys()];
  const textOf = (file?: ArrayBuffer) => file && new TextDecoder().decode(file);

  it('gives back what was written, also after a start', async () => {
    const { key, folder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    const { folder: later } = await open(key);

    expect(textOf(await later.read('job'))).toBe('Plăcuțe');
    expect(later.names()).toEqual(['job']);
  });

  it('is noise without its key', async () => {
    const { folder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    const { folder: other } = await open();

    expect(await other.read('job')).toBeUndefined();
  });

  it('keeps the last whole version when the app was stopped in the middle of the next', async () => {
    const { key, folder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    phone.files.set('LIBRARY_NO_CLOUD/people/user-ioana/job.2', { data: btoa('half a fi') });
    const { folder: later } = await open(key);

    expect(textOf(await later.read('job'))).toBe('Plăcuțe');
    await later.write('job', new Blob(['Discuri']));
    expect(textOf(await later.read('job'))).toBe('Discuri');
    expect(paths()).toEqual(['LIBRARY_NO_CLOUD/people/user-ioana/job.3']);
  });

  it('deletes nothing any more once the app is stopped, or the next one would miss what it has just found', async () => {
    const { key, folder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    phone.beforeWriting = () => {
      folder.close();
      return Promise.resolve();
    };
    await folder.write('job', new Blob(['Discuri']));
    await folder.delete('job');

    expect(paths()).toHaveLength(2);
    const { folder: later } = await open(key);
    expect(textOf(await later.read('job'))).toBe('Discuri');
  });

  it('does not take one file for another', async () => {
    const { key, folder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    const [path] = paths();
    phone.files.set(path.replace('job', 'photo'), phone.files.get(path) ?? {});
    const { folder: later } = await open(key);

    expect(await later.read('photo')).toBeUndefined();
  });

  it('leaves nothing behind', async () => {
    const { folder, PersonFolder } = await open();
    await folder.write('job', new Blob(['Plăcuțe']));
    await folder.write('photo', new Blob(['x']));
    expect(await PersonFolder.people()).toEqual(['user-ioana']);

    await folder.delete('photo');
    expect(paths()).toHaveLength(1);
    await PersonFolder.delete('user-ioana');
    expect(paths()).toEqual([]);
  });
});
