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
import { Session } from '../core/session/session';
import { Theme } from '../core/theme/theme';
import { AppWindow } from './app-window';
import { BackButton } from './back-button';
import { Cover } from './cover';
import { front } from './front';
import { Links } from './links';
import { NewWindows } from './new-windows';
import { PhoneCopy } from './phone-copy';
import { SharedFiles } from './phone-files';
import { PhoneLock } from './phone-lock';
import { PhoneSession } from './phone-session';

/** Older than this it is fetched again when the app comes to the front. */
const FRESH_MS = 10 * 60_000;

/** Runs before the first page is drawn. The router and the session start at the same time. */
export async function startApp(): Promise<void> {
  const session = inject(Session);
  const phoneSession = inject(PhoneSession);
  const lock = inject(PhoneLock);
  const sharedFiles = inject(SharedFiles);
  const copy = inject(PhoneCopy);
  const theme = inject(Theme);
  const app = inject(ApplicationRef);
  const injector = inject(EnvironmentInjector);

  inject(Links).start();
  inject(BackButton).start();
  inject(NewWindows).start();
  void sharedFiles.clear();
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
      lock.leave();
    }
  });

  const refreshCopy = () => {
    const user = session.user();
    if (user !== undefined && copy.age > FRESH_MS) {
      void copy.refresh(user);
    }
  };
  effect(() => {
    const user = session.user();
    if (user !== undefined) {
      void copy.refresh(user);
    }
  });
  effect(() => {
    // The signal is back.
    if (copy.asOf() === undefined) {
      untracked(refreshCopy);
    }
  });

  const sayGoodbye = () => void phoneSession.sayGoodbye();
  sayGoodbye();
  window.addEventListener('online', sayGoodbye);
  front.subscribe((here) => {
    if (here) {
      sayGoodbye();
      refreshCopy();
    }
  });

  await lock.start();
  const { hostView, location } = createComponent(Cover, { environmentInjector: injector });
  document.body.append(location.nativeElement as HTMLElement);
  app.attachView(hostView);
}
