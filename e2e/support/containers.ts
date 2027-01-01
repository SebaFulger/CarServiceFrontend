import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SITE } from './stack';

const run = promisify(execFile);

export async function docker(...command: string[]): Promise<string> {
  return (await run('docker', command)).stdout.trim();
}

/** The container of a service in the stack that publishes the port of the site. */
export async function containerOf(service: string): Promise<string> {
  const project = 'com.docker.compose.project';
  const stack = await first(`{{.Label "${project}"}}`, `publish=${new URL(SITE).port || '80'}`);
  return first(
    '{{.Names}}',
    `label=${project}=${stack}`,
    `label=com.docker.compose.service=${service}`,
  );
}

/** @returns what the query found, one row on each line */
export async function askDatabase(query: string): Promise<string> {
  const psql = ['psql', '--username', 'postgres', '--dbname', 'carservice', '--tuples-only'];
  return docker('exec', await containerOf('db'), ...psql, '--no-align', '--command', query);
}

async function first(format: string, ...filters: string[]): Promise<string> {
  const options = filters.flatMap((filter) => ['--filter', filter]);
  // Stopped ones too: a test may have stopped it.
  const [found] = (await docker('ps', '--all', '--format', format, ...options)).split('\n');
  if (found === '') {
    throw new Error(`No container with ${filters.join(' and ')}. Does ${SITE} run in Docker here?`);
  }
  return found;
}
