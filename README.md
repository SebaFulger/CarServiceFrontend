# CarService web app

The app that a small repair shop works in: its vehicles, their service history, the team and the shop details.
It runs in the browser, on phones and on desktops, in Romanian and English.

It is built with Angular 21 and uses Ionic for dialogs, menus and icons. All data comes from the API in the sibling
folder `CarService l`.

## Run it

You need Node 24 (22.13 or newer also works) and the API on `http://localhost:8080`.

```bash
npm ci
npm start
```

Open `http://localhost:4200`. The dev server passes everything under `/api` on to the API, so the browser sees one
origin and cookies behave as they do in production.

## Commands

| Command                                | What it does                                                           |
| -------------------------------------- | ---------------------------------------------------------------------- |
| `npm start`                            | Starts the dev server                                                  |
| `npm test -- --watch=false`            | Runs the unit tests once                                               |
| `npm test -- --watch=false --coverage` | The same, with a coverage report in `coverage/`                        |
| `npm run lint`                         | Checks the code and the accessibility of the templates                 |
| `npm run format`                       | Formats everything; `npm run format:check` only checks                 |
| `npm run build`                        | Builds for production into `dist/`                                     |
| `npm run api:types`                    | Regenerates the API types after `../CarService l/openapi.yaml` changes |

## Structure

```text
public/        files that are served as they are
src/
  app/
    core/      what exists once: API services, session, languages, theme, layout, dialogs
    shared/    building blocks that several pages use
    features/  the pages, one folder per area, each loaded when someone opens it
  i18n/        every visible text, in ro.json and en.json
  styles/      design tokens and the look of native elements
  testing/     helpers for the specs: opening the app, answering its requests, sample records
```

## Conventions

- Visible text lives only in `src/i18n/`. A test fails if the two languages do not have the same keys.
- Colours, type and spacing come from `src/styles/tokens.css`.
- `src/app/core/api/schema.d.ts` is generated. Change the contract instead.
