import { APIRequestContext, APIResponse, expect } from '@playwright/test';
import { Person } from './test';

/** Prepares what a test needs and does not look at, as the owner of the shop. */
export class Records {
  private session?: { readonly accessToken: string; readonly user: { readonly id: string } };

  constructor(
    private readonly request: APIRequestContext,
    private readonly owner: Person,
  ) {}

  /** @returns the id of what was added */
  async add(
    list:
      'customers' | 'vehicles' | 'service-records' | 'job-templates' | 'appointments' | 'time-off',
    data: object,
  ): Promise<string> {
    const { accessToken } = await this.signIn();
    const answer = await this.request.post(`/api/v1/${list}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data,
    });
    expect(answer.status(), `Adding to ${list}`).toBe(201);
    return ((await answer.json()) as { id: string }).id;
  }

  /** Of whoever signs in here. In a new shop that is the only one who can be booked. */
  async ownId(): Promise<string> {
    return (await this.signIn()).user.id;
  }

  async addWork(vehicleId: string, changes: object = {}): Promise<string> {
    const { user } = await this.signIn();
    return this.add('service-records', {
      vehicleId,
      mechanicId: user.id,
      serviceDate: '2026-01-15',
      mileageKm: 125_000,
      description: 'Schimb ulei',
      status: 'DONE',
      lines: [{ kind: 'PART', description: 'Ulei', quantity: 1, unitPrice: 390.5 }],
      ...changes,
    });
  }

  /** @returns the address that a customer gets, and the id for taking it back */
  async share(vehicleId: string): Promise<{ readonly url: string; readonly id: string }> {
    const answer = await this.send('POST', '/share-links', { vehicleId });
    const { url, link } = (await answer.json()) as { url: string; link: { id: string } };
    return { url, id: link.id };
  }

  /** For what has no page, or what the page must not be asked about itself. */
  async send(method: string, path: string, data?: object): Promise<APIResponse> {
    const answer = await this.ask(method, path, data);
    expect(answer.ok(), `${method} ${path} gave ${answer.status()}`).toBe(true);
    return answer;
  }

  /** As above, when the answer may also be a no. */
  async ask(method: string, path: string, data?: object): Promise<APIResponse> {
    const { accessToken } = await this.signIn();
    return this.request.fetch(`/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}` },
      data,
    });
  }

  private async signIn(): Promise<NonNullable<typeof this.session>> {
    if (this.session === undefined) {
      const { email, password } = this.owner;
      const answer = await this.request.post('/api/v1/auth/mobile/login', {
        data: { email, password },
      });
      this.session = (await answer.json()) as NonNullable<typeof this.session>;
    }
    return this.session;
  }
}
