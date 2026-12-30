import { NEVER, of, throwError } from 'rxjs';
import { newRequestKey, Repeatable } from './request-key';

describe('newRequestKey', () => {
  it('is a random UUID, never the same twice', () => {
    const keys = Array.from({ length: 100 }, newRequestKey);

    expect(new Set(keys).size).toBe(100);
    for (const key of keys) {
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});

describe('Repeatable', () => {
  const keys: string[] = [];
  let form: Repeatable<{ readonly name: string }>;

  beforeEach(() => {
    keys.length = 0;
    form = new Repeatable();
  });

  function fail(name: string): Promise<void> {
    return form
      .send({ name }, (_body, key) => {
        keys.push(key);
        return throwError(() => new Error());
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  function save(name: string): Promise<string> {
    return form.send({ name }, (body, key) => {
      keys.push(key);
      return of(body.name);
    });
  }

  it('keeps the key of a request until it is saved', async () => {
    await fail('Ion');
    await fail('Ion');
    await save('Ion');
    await save('Ion');

    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it('gives a changed request its own key, and the old one back if the change is undone', async () => {
    await fail('Ion');
    await fail('Ioan');
    await fail('Ion');

    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });

  it('keeps the key while an answer is still missing', async () => {
    void form.send({ name: 'Ion' }, (_body, key) => {
      keys.push(key);
      return NEVER;
    });
    await fail('Ion');

    expect(keys[1]).toBe(keys[0]);
  });
});
