const CONTRACT = '../CarService l/openapi.yaml';

interface FileSystem {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

/** The values of a list in the contract itself, not in the types that were generated from it. */
export async function valuesOf(schema: string): Promise<string[]> {
  const { readFileSync } = await vi.importActual<FileSystem>('node:fs');
  const [, values] =
    new RegExp(`\\n    ${schema}:\\n(?: {6}.*\\n)*? {6}enum:\\n((?: {8}- \\w+\\n)+)`).exec(
      readFileSync(CONTRACT, 'utf8'),
    ) ?? [];
  return values.match(/\w+/g) ?? [];
}
