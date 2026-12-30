/**
 * The web app and the API share one origin, through the dev proxy locally and the reverse proxy in
 * production. The app for phones has no such origin and is built with `environment.app.ts` instead.
 */
export const environment = {
  apiBaseUrl: '/api/v1',
};
