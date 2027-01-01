import { randomUUID } from 'node:crypto';
import { askDatabase } from './containers';

export interface Admin {
  readonly email: string;
  readonly password: string;
}

const PASSWORD = 'parola-doar-pentru-teste';
/** Of the password above, in the way of the API. */
const HASH = '{bcrypt}$2a$10$IF1rZ7pJ1h5HBR8jhDTeFOhDr4iwl9wPbbXkhppFbbBwbxvtCc7wG';

/**
 * A new platform admin. No route of the API makes one, and there must never be one: on a server a script does it (ADR
 * 0009). Here it is one row, written into the database of the stack that publishes the port of the site.
 */
export async function createAdmin(): Promise<Admin> {
  const email = `admin-${randomUUID()}@example.test`;
  await askDatabase(
    'INSERT INTO platform_admins (id, email, password_hash, created_at) ' +
      `VALUES (gen_random_uuid(), '${email}', '${HASH}', now())`,
  );
  return { email, password: PASSWORD };
}
