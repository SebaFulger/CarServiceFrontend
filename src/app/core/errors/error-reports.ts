import { DOCUMENT, ErrorHandler, inject, Injectable } from '@angular/core';

/**
 * Logs every error, and reports where it happened if nginx has filled in an address for reports. Most
 * visits have no error, so the code that sends one is loaded only with the first.
 */
@Injectable()
export class ErrorReports extends ErrorHandler {
  private readonly settings = inject(DOCUMENT).querySelector<HTMLMetaElement>(
    'meta[name="error-reports"]',
  );

  override handleError(error: unknown): void {
    super.handleError(error);
    const { settings } = this;
    if (settings?.content.startsWith('http')) {
      this.load()
        .then(({ report }) => {
          report(error, settings);
        })
        // An error about the report would come back here and ask for the next one.
        .catch(() => undefined);
    }
  }

  private load(): Promise<typeof import('./sentry')> {
    return import('./sentry');
  }
}
