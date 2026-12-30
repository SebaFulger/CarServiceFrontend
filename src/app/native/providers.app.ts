import { HttpInterceptorFn } from '@angular/common/http';
import { EnvironmentProviders, provideAppInitializer, Provider } from '@angular/core';
import { APP_LOCK } from '../core/device/app-lock';
import { SessionKeeper } from '../core/session/session-keeper';
import { FileOpener } from '../shared/attachments/file-opener';
import { FileSaver } from '../shared/download/file-saver';
import { LinkSharer } from '../shared/share-links/link-sharer';
import { versionInterceptor } from './outdated';
import { PhoneFileOpener, PhoneFileSaver, PhoneLinkSharer } from './phone-files';
import { PhoneLock } from './phone-lock';
import { PhoneSession } from './phone-session';
import { startApp } from './start-app';

/** Takes the place of `providers.ts` in the phone apps. */
export const nativeProviders: (Provider | EnvironmentProviders)[] = [
  { provide: SessionKeeper, useExisting: PhoneSession },
  { provide: APP_LOCK, useExisting: PhoneLock },
  { provide: FileSaver, useExisting: PhoneFileSaver },
  { provide: LinkSharer, useExisting: PhoneLinkSharer },
  { provide: FileOpener, useExisting: PhoneFileOpener },
  provideAppInitializer(startApp),
];

export const nativeInterceptors: HttpInterceptorFn[] = [versionInterceptor];
