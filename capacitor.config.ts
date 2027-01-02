import type { CapacitorConfig } from '@capacitor/cli';

/** The shell of the phone apps (ADR 0015). `ci/build-app.sh` builds what lies in it. */
const config: CapacitorConfig = {
  appId: 'ro.carservice.app',
  appName: 'CarService',
  webDir: 'dist/app/browser',
  // Otherwise every call is logged with its values, also the one that stores the refresh token (ADR 0016).
  loggingBehavior: 'none',
  // The oldest web view that Angular supports. An older one gets a page that says what to do.
  android: { minWebViewVersion: 111 },
  server: { errorPath: 'web-view-too-old.html' },
  plugins: {
    // Also while the app is open.
    PushNotifications: { presentationOptions: ['banner', 'list', 'sound'] },
    SystemBars: {
      // The page reaches under the bars of the system and keeps away from them by itself.
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
