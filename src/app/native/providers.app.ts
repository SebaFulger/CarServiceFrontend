import { HttpInterceptorFn } from '@angular/common/http';
import { EnvironmentProviders, inject, provideAppInitializer, Provider } from '@angular/core';
import { NoPreloading, PreloadingStrategy } from '@angular/router';
import { APP_LOCK } from '../core/device/app-lock';
import { APP_NOTIFICATIONS } from '../core/device/app-notifications';
import { OFFLINE_COPY } from '../core/device/offline-copy';
import { OUTBOX } from '../core/device/outbox';
import { PAGE_MEMORY } from '../core/device/page-memory';
import { PLATE_READER } from '../core/device/plate-reader';
import { ServerClock } from '../core/device/server-clock';
import { SessionKeeper } from '../core/session/session-keeper';
import { FileOpener } from '../shared/attachments/file-opener';
import { FileSaver } from '../shared/download/file-saver';
import { LinkSharer } from '../shared/share-links/link-sharer';
import { copyInterceptor } from './copy-interceptor';
import { deletionInterceptor } from './deletion-interceptor';
import { outboxInterceptor } from './outbox-interceptor';
import { versionInterceptor } from './outdated';
import { PhoneClock } from './phone-clock';
import { PhoneCopy } from './phone-copy';
import { PhoneFileOpener, PhoneFileSaver, PhoneLinkSharer } from './phone-files';
import { PhoneLock } from './phone-lock';
import { PhoneOutbox } from './phone-outbox';
import { PhonePageMemory } from './phone-page-memory';
import { PhonePlateReader } from './phone-plate-reader';
import { canNotify, PhonePush } from './phone-push';
import { PhoneSession } from './phone-session';
import { startApp } from './start-app';

/** Takes the place of `providers.ts` in the phone apps. */
export const nativeProviders: (Provider | EnvironmentProviders)[] = [
  { provide: SessionKeeper, useExisting: PhoneSession },
  { provide: APP_LOCK, useExisting: PhoneLock },
  { provide: APP_NOTIFICATIONS, useFactory: () => (canNotify() ? inject(PhonePush) : null) },
  { provide: OFFLINE_COPY, useExisting: PhoneCopy },
  { provide: OUTBOX, useExisting: PhoneOutbox },
  { provide: PAGE_MEMORY, useExisting: PhonePageMemory },
  { provide: ServerClock, useExisting: PhoneClock },
  { provide: PLATE_READER, useExisting: PhonePlateReader },
  { provide: FileSaver, useExisting: PhoneFileSaver },
  { provide: LinkSharer, useExisting: PhoneLinkSharer },
  { provide: FileOpener, useExisting: PhoneFileOpener },
  // All pages lie on the phone already. Reading them ahead only holds up the first one on a slow phone.
  { provide: PreloadingStrategy, useExisting: NoPreloading },
  provideAppInitializer(startApp),
];

export const nativeInterceptors: HttpInterceptorFn[] = [
  deletionInterceptor,
  outboxInterceptor,
  copyInterceptor,
  versionInterceptor,
];
