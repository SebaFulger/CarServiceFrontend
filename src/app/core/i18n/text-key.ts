import type ro from '../../../i18n/ro.json';

type Leaves<Tree> = {
  [Name in keyof Tree & string]: Tree[Name] extends string ? Name : `${Name}.${Leaves<Tree[Name]>}`;
}[keyof Tree & string];

/** Every key of `ro.json`. A key that does not exist fails the build, in templates as well. */
export type TextKey = Leaves<typeof ro>;

/** Texts with one version per Romanian plural form: 1 minut, 5 minute, 20 de minute. */
export type CountKey =
  Leaves<(typeof ro)['count']> extends `${infer Name}.${string}` ? `count.${Name}` : never;
