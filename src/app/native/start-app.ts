import {
  ApplicationRef,
  createComponent,
  effect,
  EnvironmentInjector,
  inject,
  untracked,
} from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { followTextSize } from '../core/layout/text-size';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';
import { Theme } from '../core/theme/theme';
import { OutboxTexts } from '../shared/waiting/outbox-texts';
import { AppWindow } from './app-window';
import { BackButton } from './back-button';
import { Cover } from './cover';
import { front } from './front';
import { CameraPhotos } from './camera-photos';
import { Links } from './links';
import { NewWindows } from './new-windows';
import { PhoneClock } from './phone-clock';
import { PhoneCopy } from './phone-copy';
import { SharedFiles } from './phone-files';
import { PhoneLock } from './phone-lock';
import { PhoneOutbox } from './phone-outbox';
import { PhonePageMemory } from './phone-page-memory';
import { PhonePush } from './phone-push';
import { PhoneSession } from './phone-session';
import { PhoneSystem } from './phone-system';

/** Older than this it is fetched again when the app comes to the front. */
const FRESH_MS = 10 * 60_000;

/** Runs before the first page is drawn. The router and the session start at the same time. */
export async function startApp(): Promise<void> {
  const session = inject(Session);
  const phoneSession = inject(PhoneSession);
  const lock = inject(PhoneLock);
  const sharedFiles = inject(SharedFiles);
  const copy = inject(PhoneCopy);
  const outbox = inject(PhoneOutbox);
  const pageMemory = inject(PhonePageMemory);
  const clock = inject(PhoneClock);
  const cameraPhotos = inject(CameraPhotos);
  const overlays = inject(Overlays);
  const outboxTexts = inject(OutboxTexts);
  const theme = inject(Theme);
  const app = inject(ApplicationRef);
  const injector = inject(EnvironmentInjector);

  inject(Links).start();
  inject(BackButton).start();
  inject(NewWindows).start();
  cameraPhotos.start();
  inject(PhonePush).start();
  void sharedFiles.clear();
  void PhoneSystem.clearCaches();
  // Android enlarges the text of a web view by itself.
  if (Capacitor.getPlatform() === 'ios') {
    followTextSize();
  }

  effect(() => {
    void AppWindow.setTheme({ theme: theme.choice() });
  });
  effect(() => {
    if (session.endReason() !== undefined) {
      void sharedFiles.clear();
      void cameraPhotos.delete();
      void PhoneSystem.clearCaches();
      lock.leave();
    }
  });
  effect(() => {
    if (session.status() === 'anonymous') {
      untracked(() => void outbox.lookAfterOthers());
    }
  });
  effect(() => {
    if (clock.isWrong()) {
      void untracked(() => overlays.notify(outboxTexts.clockWrong()));
    }
  });

  const refreshCopy = () => {
    const user = session.user();
    if (user !== undefined && copy.age > FRESH_MS) {
      void copy.refresh(user, session.sitting);
    }
  };
  effect(() => {
    const user = session.user();
    if (user !== undefined) {
      void outbox.open(user, session.sitting);
      void pageMemory.open(user.id, session.sitting);
      void copy.refresh(user, session.sitting);
    }
  });
  effect(() => {
    // The signal is back.
    if (copy.asOf() === undefined) {
      untracked(() => {
        refreshCopy();
        outbox.wake();
      });
    }
  });

  const sayGoodbye = () => void phoneSession.sayGoodbye();
  sayGoodbye();
  window.addEventListener('online', () => {
    sayGoodbye();
    outbox.wake();
  });
  front.subscribe((here) => {
    if (here) {
      sayGoodbye();
      refreshCopy();
      outbox.wake();
    }
  });

  await lock.start();
  const { hostView, location } = createComponent(Cover, { environmentInjector: injector });
  document.body.append(location.nativeElement as HTMLElement);
  app.attachView(hostView);
}
