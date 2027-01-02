import { screen, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { openApp, textOf } from '../../../testing/open-app';
import { LegalDocument } from '../../core/api/models';

const PRIVACY: LegalDocument = {
  document: 'PRIVACY',
  version: '2027-02-01',
  draft: false,
  title: 'Politica de confidențialitate',
  sections: [
    { blocks: [{ kind: 'PARAGRAPH', text: 'Ce facem cu datele <b>tale</b>.' }] },
    {
      heading: 'Cine primește date',
      blocks: [
        { kind: 'LIST', items: ['găzduirea', 'emailul'] },
        {
          kind: 'TABLE',
          header: ['Cine', 'Pentru ce'],
          rows: [
            ['Nord Hosting', 'Serverul'],
            ['Posta Mail', 'Emailurile'],
          ],
        },
      ],
    },
  ],
};

describe('LegalPage', () => {
  const PATH = '/api/v1/legal/PRIVACY';

  it('shows the text of the server to anybody, as text and never as markup', async () => {
    await openApp('/privacy');
    const request = await nextRequest('GET', PATH);
    expect(queryOf(request)).toEqual({ language: 'RO' });
    request.flush(PRIVACY);

    await screen.findByRole('heading', { level: 1, name: 'Politica de confidențialitate' });
    expect(screen.getByText('Valabil din 1 feb. 2027')).toBeTruthy();
    expect(screen.getByText('Ce facem cu datele <b>tale</b>.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Cine primește date' })).toBeTruthy();
    const [, hosting] = within(screen.getByRole('table')).getAllByRole('row');
    expect(within(hosting).getAllByRole('cell').map(textOf)).toEqual(['Nord Hosting', 'Serverul']);
    expect(screen.queryByText(/^Ciornă/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Înapoi la Cont' })).toBeNull();
  });

  it('says above a draft that it is one', async () => {
    await openApp('/privacy');
    (await nextRequest('GET', PATH)).flush({ ...PRIVACY, draft: true });

    const mark = await screen.findByText('Ciornă. Textul nu a fost verificat încă de un avocat.');
    const text = screen.getByText(/^Ce facem/);
    expect(mark.compareDocumentPosition(text)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('puts the name of each column next to its value on a phone', async () => {
    usePhone();
    await openApp('/privacy');
    (await nextRequest('GET', PATH)).flush(PRIVACY);

    await screen.findByText('Nord Hosting');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('term').map(textOf)).toEqual([
      'Cine',
      'Pentru ce',
      'Cine',
      'Pentru ce',
    ]);
  });

  it('asks for the text in the other language once that is chosen', async () => {
    const user = await openApp('/privacy');
    (await nextRequest('GET', PATH)).flush(PRIVACY);
    await user.click(await screen.findByRole('radio', { name: 'English' }));

    const english = await nextRequest('GET', PATH);
    expect(queryOf(english)).toEqual({ language: 'EN' });
    english.flush({ ...PRIVACY, title: 'Privacy policy' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeTruthy();
  });

  it('speaks the language of an app that has opened it, and does not keep that for good', async () => {
    await openApp('/privacy?lang=ro', { language: 'en' });

    const request = await nextRequest('GET', PATH);
    expect(queryOf(request)).toEqual({ language: 'RO' });
    request.flush(PRIVACY);
    expect(await screen.findByText('Valabil din 1 feb. 2027')).toBeTruthy();
    expect(localStorage.getItem('carservice.language')).toBe('en');
  });

  it('stays in the language of the visitor if the address names one that nobody here speaks', async () => {
    await openApp('/privacy?lang=xx', { language: 'en' });

    expect(queryOf(await nextRequest('GET', PATH))).toEqual({ language: 'EN' });
  });

  it('has a name before the text is there, and can be asked for again', async () => {
    const user = await openApp('/privacy');
    loseConnection(await nextRequest('GET', PATH));

    expect(screen.getByRole('heading', { level: 1, name: 'Confidențialitate' })).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', PATH)).flush(PRIVACY);
    expect(await screen.findByText('Nord Hosting')).toBeTruthy();
  });

  it.each([
    ['/terms', 'TERMS'],
    ['/data-processing', 'DATA_PROCESSING'],
    ['/cookies', 'COOKIES'],
  ])('is at %s too', async (address, document) => {
    await openApp(address);

    expect((await nextRequest('GET', `/api/v1/legal/${document}`)).request.url).toBeTruthy();
  });

  it('leads someone who is signed in back to the account, where the links are', async () => {
    const user = await openApp('/account', { as: 'MECHANIC' });
    await user.click(await screen.findByRole('link', { name: 'Confidențialitate' }));
    (await nextRequest('GET', PATH)).flush(PRIVACY);

    const back = await screen.findByRole('link', { name: 'Înapoi la Cont' });
    expect(back.getAttribute('href')).toBe('/account');
  });
});
