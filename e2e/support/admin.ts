import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { SITE } from './stack';

export interface Admin {
  readonly email: string;
  readonly password: string;
}

const PASSWORD = 'parola-doar-pentru-teste';
/** Of the password above, in the way of the API. */
const HASH = '{bcrypt}$2a$10$IF1rZ7pJ1h5HBR8jhDTeFOhDr4iwl9wPbbXkhppFbbBwbxvtCc7wG';

const run = promisify(execFile);

/**
 * A new platform admin. No route of the API makes one, and there must never be one: on a server a script does it (ADR
 * 0009). Here it is one row, written into the database of the stack that publishes the port of the site.
 */
export async function createAdmin(): Promise<Admin> {
  const email = `admin-${randomUUID()}@example.test`;
  const insert =
    'INSERT INTO platform_admins (id, email, password_hash, created_at) ' +
    `VALUES (gen_random_uuid(), '${email}', '${HASH}', now())`;
  const psql = ['psql', '--username', 'postgres', '--dbname', 'carservice', '--command', insert];
  await run('docker', ['exec', await findDatabase(), ...psql]);
  return { email, password: PASSWORD };
}

async function findDatabase(): Promise<string> {
  const project = 'com.docker.compose.project';
  const stack = await firstContainer(
    `{{.Label "${project}"}}`,
    `publish=${new URL(SITE).port || '80'}`,
  );
  return firstContainer(
    '{{.Names}}',
    `label=${project}=${stack}`,
    'label=com.docker.compose.service=db',
  );
}

async function firstContainer(format: string, ...filters: string[]): Promise<string> {
  const { stdout } = await run('docker', [
    'ps',
    '--format',
    format,
    ...filters.flatMap((filter) => ['--filter', filter]),
  ]);
  const [found] = stdout.trim().split('\n');
  if (found === '') {
    throw new Error(`No container with ${filters.join(' and ')}. Does ${SITE} run in Docker here?`);
  }
  return found;
}
