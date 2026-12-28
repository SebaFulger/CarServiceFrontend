interface FileSystem {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
  readonly readdirSync: (path: string, options: { recursive: true }) => string[];
}

const fileSystem = () => vi.importActual<FileSystem>('node:fs');

/**
 * The values of a list in the contract itself, not in the types that were generated from it. A list that
 * is written in another way, even in part, is an error, or a test could pass without looking at a value.
 */
export async function valuesOf(schema: string): Promise<string[]> {
  const contract = (await fileSystem()).readFileSync('../CarService l/openapi.yaml', 'utf8');
  const list = new RegExp(
    `\\n    ${schema}:\\n(?: {6}.*\\n)*? {6}enum:\\n((?: {8}- \\w+\\n)+)(?! {8})`,
  );
  const values = list.exec(contract)?.[1].match(/\w+/g);
  if (!values) {
    throw new Error(`openapi.yaml has no list "${schema}" with one value on each line.`);
  }
  return values;
}

/** The page that nginx fills in and serves. */
export async function indexPage(): Promise<Document> {
  const html = (await fileSystem()).readFileSync('src/index.html', 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

/** The code and the templates of the app, without its tests. */
export async function sources(): Promise<{ path: string; content: string }[]> {
  const { readdirSync, readFileSync } = await fileSystem();
  return readdirSync('src/app', { recursive: true })
    .filter((path) => /(?<!\.spec|\.d)\.(ts|html)$/.test(path))
    .map((path) => ({ path, content: readFileSync(`src/app/${path}`, 'utf8') }));
}
