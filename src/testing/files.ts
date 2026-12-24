interface FileSystem {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
  readonly readdirSync: (path: string, options: { recursive: true }) => string[];
}

const fileSystem = () => vi.importActual<FileSystem>('node:fs');

/** The values of a list in the contract itself, not in the types that were generated from it. */
export async function valuesOf(schema: string): Promise<string[]> {
  const contract = (await fileSystem()).readFileSync('../CarService l/openapi.yaml', 'utf8');
  const list = new RegExp(`\\n    ${schema}:\\n(?: {6}.*\\n)*? {6}enum:\\n((?: {8}- \\w+\\n)+)`);
  return list.exec(contract)?.[1].match(/\w+/g) ?? [];
}

/** The code and the templates of the app, without its tests. */
export async function sources(): Promise<{ path: string; content: string }[]> {
  const { readdirSync, readFileSync } = await fileSystem();
  return readdirSync('src/app', { recursive: true })
    .filter((path) => /(?<!\.spec|\.d)\.(ts|html)$/.test(path))
    .map((path) => ({ path, content: readFileSync(`src/app/${path}`, 'utf8') }));
}
