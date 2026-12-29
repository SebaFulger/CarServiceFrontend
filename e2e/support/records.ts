import { APIRequestContext, expect } from '@playwright/test';
import { Person } from './test';

/** Prepares what a test needs and does not look at, as the owner of the shop. */
export class Records {
  private session?: { readonly accessToken: string; readonly user: { readonly id: string } };

  constructor(
    private readonly request: APIRequestContext,
    private readonly owner: Person,
  ) {}

  /** @returns the id of what was added */
  async add(list: 'customers' | 'vehicles' | 'service-records', data: object): Promise<string> {
    const { accessToken } = await this.signIn();
    const answer = await this.request.post(`/api/v1/${list}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data,
    });
    expect(answer.status(), `Adding to ${list}`).toBe(201);
    return ((await answer.json()) as { id: string }).id;
  }

  async addWork(vehicleId: string): Promise<string> {
    const { user } = await this.signIn();
    return this.add('service-records', {
      vehicleId,
      mechanicId: user.id,
      serviceDate: '2026-01-15',
      mileageKm: 125_000,
      description: 'Schimb ulei',
      status: 'DONE',
      lines: [{ kind: 'PART', description: 'Ulei', quantity: 1, unitPrice: 390.5 }],
      // For the API before work had lines.
      total: 390.5,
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
