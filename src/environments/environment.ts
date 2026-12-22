/**
 * The web app and the API share one origin, through the dev proxy locally and the reverse proxy in
 * production. The phone build has no such origin and will replace this file with an absolute URL.
 */
export const environment = {
  apiBaseUrl: '/api/v1',
};
