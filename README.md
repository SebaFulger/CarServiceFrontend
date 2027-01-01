# CarService web app

The app that a small repair shop works in: its customers and vehicles, their service history, the team and the shop details.
It runs in the browser, on phones and on desktops, in Romanian and English.

It is built with Angular 21 and uses Ionic for dialogs, menus and icons. All data comes from the API in the sibling
folder `CarService l`.

## Run it

You need Node 24 (22.13 or newer also works) and the API on `http://localhost:8080`.

```bash
npm ci
npm start
```

Open `http://localhost:4200`. The dev server passes everything under `/api` on to the API (`proxy.conf.json`), so the
browser sees one origin and cookies behave as they do in production. There, nginx serves the build and does the same;
its configuration is in `nginx/`.

To run it with the API and everything else it needs, in Docker, see `README.md` in `CarService l`.

## Settings

One build runs everywhere. nginx fills in these names in `index.html` each time it serves the page:

| Name                                    | What it becomes                                                      |
| --------------------------------------- | -------------------------------------------------------------------- |
| `__CSP_NONCE__`                         | A new value that lets Angular and Ionic add styles                   |
| `__SENTRY_DSN__`                        | Where errors are reported. If it is empty, nothing is loaded or sent |
| `__SENTRY_ENVIRONMENT__`, `__RELEASE__` | What a report says about where it comes from                         |

The dev server leaves them as they are. The app works the same then, without error reports.

A report says where an error happened, in our own scripts, and never what the message was, because it can quote what
people typed. `src/app/core/errors/sentry.ts` lists what it may hold. The source maps that turn its lines back into our
code are not in the image; `npm run build` on the same commit writes them again.

## Commands

| Command                                | What it does                                                           |
| -------------------------------------- | ---------------------------------------------------------------------- |
| `npm start`                            | Starts the dev server                                                  |
| `npm test -- --watch=false`            | Runs the unit tests once                                               |
| `npm test -- --watch=false --coverage` | The same, with a coverage report in `coverage/`                        |
| `npm run e2e`                          | Runs the browser tests against the whole stack, see below              |
| `npm run e2e:webkit`                   | The same tests in WebKit, in a Linux container                         |
| `npm run lint`                         | Checks the code and the accessibility of the templates                 |
| `npm run format`                       | Formats everything; `npm run format:check` only checks                 |
| `npm run build`                        | Builds for production into `dist/`, with source maps for error reports |
| `npm run api:types`                    | Regenerates the API types after `../CarService l/openapi.yaml` changes |

The browser tests in `e2e/` run against the whole stack. Start it in `CarService l`, with higher limits, because every
test registers a shop: `docker compose -f compose.yaml -f "../car-service-frontend l/e2e/compose.yaml" up --build -d --wait`.
Get the browser once with `npx playwright install chromium`. On a Mac, `npm run e2e` runs Chromium only and
`npm run e2e:webkit` runs WebKit in a Linux container, because Playwright's WebKit has crashed the Mac itself. On Linux
`npm run e2e` runs both, after `npx playwright install chromium webkit`. If the ports are not the usual ones, `E2E_URL` is the
address of the site and `E2E_MAIL_URL` that of Mailpit. The stack has to run in Docker on the same machine: a platform
admin is one row that `e2e/support/admin.ts` writes into its database, because no route of the API makes one.
All tests share one address, and nginx takes 100 connections and three uploads at once from it. A browser opens six
connections without HTTPS, so close the windows that a test no longer needs.
What is in `e2e/alone/` switches something off for every shop, so it runs when all other tests are over, and only in
Chromium.

`e2e/speed/` measures how long the first visit takes on a phone: how long until a page is there and reacts, over 4G and slow
4G, and what had to be loaded for it. The specification wants less than 3 s over 4G. Add a third file to the two above,
`-f "../car-service-frontend l/e2e/speed/compose.yaml"`, and start it with
`E2E_SLOWDOWN=4 npm run e2e`. The processor is made that many times slower: 4 is usual for a mid-range phone, and on a fast Mac
6 is closer to one. `E2E_SECURE_URL` is the address if it is not `https://carservice.localhost:8443`. Nothing else may run
meanwhile.

`ci/verify.sh` runs all the checks of the code that the workflow runs. The web app is published together with the API, by
the workflow in the repository of the API.

`ci/build-android.sh` and `ci/build-ios.sh` build the phone apps without a signature, as the workflows do. They need the
address of a server in `API_ORIGIN` and that of its files in `FILES_ORIGIN`. Android needs Java 21 and the Android SDK, iOS
a Mac with Xcode 27. How a version gets into the stores is in `docs/runbook.md` of the API.

## Structure

```text
public/        files that are served as they are
e2e/           the browser tests: what a person does, step by step
src/
  app/
    core/      what exists once: API services, session, languages, theme, layout, dialogs, error reports
    shared/    building blocks that several pages use
    features/  the pages, one folder per area, each loaded when someone opens it
    native/    what only the apps for phones do. Empty in the web build
  i18n/        every visible text, in ro.json and en.json
  styles/      design tokens and the look of native elements; app.css is only for the apps
  testing/     helpers for the specs: opening the app, answering its requests, sample records
```

## Platform admins

`/admin` is for the people who run the platform. No page links to it. It has its own sign-in, its own HTTP client and no
part in the session of a shop, and is loaded only when someone opens it. The accounts are made on the server, see the
runbook of the API.

## Conventions

- Visible text lives only in `src/i18n/`. A test fails if the two languages do not have the same keys.
- The apps for phones are the same code, built with the configuration `app`. Where a phone does something in its own way,
  `core/` or `shared/` has an abstract class or a token with what a browser does, and `native/` replaces it.
- Colours, type and spacing come from `src/styles/tokens.css`.
- `src/app/core/api/schema.d.ts` is generated. Change the contract instead.
