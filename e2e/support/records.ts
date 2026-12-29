import { APIRequestContext, expect } from '@playwright/test';
import { Person } from './test';

/** Prepares what a test needs and does not look at, as the owner of the shop. */
export class Records {
  private token?: string;

  constructor(
    private readonly request: APIRequestContext,
    private readonly owner: Person,
  ) {}

  /** @returns the id of what was added */
  async add(list: 'customers' | 'vehicles' | 'service-records', data: object): Promise<string> {
    const answer = await this.request.post(`/api/v1/${list}`, {
      headers: { Authorization: `Bearer ${(this.token ??= await this.signIn())}` },
      data,
    });
    expect(answer.status(), `Adding to ${list}`).toBe(201);
    return ((await answer.json()) as { id: string }).id;
  }

  private async signIn(): Promise<string> {
    const { email, password } = this.owner;
    const answer = await this.request.post('/api/v1/auth/mobile/login', {
      data: { email, password },
    });
    return ((await answer.json()) as { accessToken: string }).accessToken;
  }
}
