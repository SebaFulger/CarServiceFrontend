import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstRecursiveVisitor,
  TmplAstText,
  TmplAstTextAttribute,
  tmplAstVisitAll,
} from '@angular/compiler';
import ro from '../../../i18n/ro.json';
import { sources } from '../../../testing/files';

/** Attributes that people see or hear. */
const READ_OUT = /^(alt|aria-description|aria-label|aria-valuetext|label|placeholder|title)$/;

/** Collects the words of a template that do not come from the language files. */
class WrittenWords extends TmplAstRecursiveVisitor {
  readonly found: string[] = [];

  override visitText({ value }: TmplAstText): void {
    this.add(value);
  }

  override visitBoundText({ sourceSpan }: TmplAstBoundText): void {
    this.add(sourceSpan.toString().replace(/\{\{.*?\}\}/gs, ''));
  }

  override visitTextAttribute({ name, value }: TmplAstTextAttribute): void {
    if (READ_OUT.test(name)) {
      this.add(value);
    }
  }

  private add(text: string): void {
    if (/\p{L}/u.test(text)) {
      this.found.push(text.trim());
    }
  }
}

function keysOf(tree: object, path = ''): string[] {
  return Object.entries(tree).flatMap(([name, value]) =>
    typeof value === 'string' ? [path + name] : keysOf(value as object, `${path}${name}.`),
  );
}

describe('templates', () => {
  it('contain no words of their own', async () => {
    const templates = (await sources()).flatMap(({ path, content }) =>
      path.endsWith('.html')
        ? [{ path, template: content }]
        : [...content.matchAll(/template: `(.*?)`,\n/gs)].map(([, template]) => ({
            path,
            template,
          })),
    );

    const written = templates.flatMap(({ path, template }) => {
      const words = new WrittenWords();
      tmplAstVisitAll(words, parseTemplate(template, path).nodes);
      return words.found.map((text) => `${path}: ${text}`);
    });

    expect(templates.length).toBeGreaterThan(20);
    expect(written).toEqual([]);
  });

  it('leave an email as it is typed where it is checked', async () => {
    // Chrome turns ana@mașină.ro in a field of this type into ana@xn--main-3sa97n.ro and says nothing about it.
    const rewritten = (await sources()).filter(({ content }) => content.includes('type="email"'));

    expect(rewritten.map(({ path }) => path)).toEqual(['features/auth/sign-in.html']);
  });

  it('and code use every text', async () => {
    const all = (await sources()).map(({ content }) => content).join('\n');

    const unused = keysOf(ro).filter((key) => {
      // The plural form is chosen by the number, and the theme by its name.
      const name = key
        .replace(/^(count\.\w+)\.\w+$/, '$1')
        .replace(/^(theme|language)\.\w+$/, '$1.');
      return !new RegExp(`['"\`]${name}(?:\\$\\{|['"\`])`).test(all) && !all.includes(`'${key}'`);
    });

    expect(unused).toEqual([]);
  });
});
