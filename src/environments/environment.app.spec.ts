describe('the environment of the app', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    document.querySelector('meta[name="api-origin"]')?.remove();
  });

  function writeInto(origin: string): void {
    const setting = document.createElement('meta');
    setting.name = 'api-origin';
    setting.content = origin;
    document.head.append(setting);
  }

  it('asks the server that the build has written into the page', async () => {
    writeInto('https://app.carservice.test');

    const { environment } = await import('./environment.app');

    expect(environment.apiBaseUrl).toBe('https://app.carservice.test/api/v1');
  });

  it('does not start without one, instead of asking the phone itself', async () => {
    writeInto('__API_ORIGIN__');

    await expect(import('./environment.app')).rejects.toThrow('where the API is');
  });
});
