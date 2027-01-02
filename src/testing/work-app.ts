import {
  HttpBackend,
  HttpEvent,
  HttpRequest,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, NEVER, Observable } from 'rxjs';
import { AppointmentsApi } from '../app/core/api/appointments-api';
import { DocumentsApi } from '../app/core/api/documents-api';
import { FilesApi } from '../app/core/api/files-api';
import { CurrentUser } from '../app/core/api/models';
import { ServiceRecordsApi } from '../app/core/api/service-records-api';
import { timeoutInterceptor } from '../app/core/api/timeout-interceptor';
import { UsersApi } from '../app/core/api/users-api';
import { PAGE_MEMORY } from '../app/core/device/page-memory';
import { Session } from '../app/core/session/session';
import { sessionInterceptor } from '../app/core/session/session-interceptor';
import { SessionKeeper } from '../app/core/session/session-keeper';
import { SessionTabs } from '../app/core/session/session-tabs';
import { UnsentNote } from '../app/shared/attachments/unsent-note';
import { FakeWorkServer } from './fake-work-server';

/** A phone shows the app once, so there is nobody to talk to. */
const ONLY_ONE: Pick<SessionTabs, 'messages' | 'tell' | 'exclusively'> = {
  messages: EMPTY,
  tell: () => undefined,
  exclusively: (work) => work(),
};

/**
 * The app for phones without its pages, which use the services in here: the real queue, copy and session behind the real
 * interceptors, with only the server and the native half faked. Several can run in one test, and each is an app of its
 * own. Make the `FakePhone` first.
 *
 * @param folders Instead of the encrypted ones on the disk of the phone.
 */
export async function openWorkApp(server: FakeWorkServer, folders?: object) {
  const [
    { nativeInterceptors },
    { Folders: RealFolders },
    { OutboxFolders },
    { Seen },
    { OutboxRequests },
    { PhoneClock },
    { PhoneCopy },
    { PhoneOutbox },
    { PhonePageMemory },
    { PhoneSession },
    { Vault },
  ] = await Promise.all([
    import('../app/native/providers.app'),
    import('../app/native/folders'),
    import('../app/native/outbox-files'),
    import('../app/native/outbox-interceptor'),
    import('../app/native/outbox-requests'),
    import('../app/native/phone-clock'),
    import('../app/native/phone-copy'),
    import('../app/native/phone-outbox'),
    import('../app/native/phone-page-memory'),
    import('../app/native/phone-session'),
    import('../app/native/vault'),
  ]);
  let isDead = false;
  const injector = createEnvironmentInjector(
    [
      provideHttpClient(
        withInterceptors([timeoutInterceptor, ...nativeInterceptors, sessionInterceptor]),
      ),
      {
        provide: HttpBackend,
        useValue: {
          // Nothing that is still on its way reaches an app that the phone has stopped.
          handle: (request: HttpRequest<unknown>) =>
            isDead
              ? NEVER
              : new Observable<HttpEvent<unknown>>((app) => {
                  const whileAlive = (go: () => void) => {
                    if (!isDead) {
                      go();
                    }
                  };
                  return server.answer(request).subscribe({
                    next: (event) => {
                      whileAlive(() => {
                        app.next(event);
                      });
                    },
                    error: (error: unknown) => {
                      whileAlive(() => {
                        app.error(error);
                      });
                    },
                    complete: () => {
                      whileAlive(() => {
                        app.complete();
                      });
                    },
                  });
                }),
        },
      },
      { provide: SessionTabs, useValue: ONLY_ONE },
      { provide: SessionKeeper, useExisting: PhoneSession },
      ...[Session, PhoneSession, PhoneOutbox, PhoneCopy, PhoneClock, Vault],
      folders === undefined ? RealFolders : { provide: RealFolders, useValue: folders },
      ...[OutboxFolders, OutboxRequests, Seen, PhonePageMemory, UnsentNote],
      { provide: PAGE_MEMORY, useExisting: PhonePageMemory },
      ...[AppointmentsApi, ServiceRecordsApi, FilesApi, DocumentsApi, UsersApi],
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const session = injector.get(Session);
  const outbox = injector.get(PhoneOutbox);
  const copy = injector.get(PhoneCopy);
  const pageMemory = injector.get(PhonePageMemory);

  /** What `start-app.ts` does whenever somebody else is there. */
  async function follow(): Promise<void> {
    const user = session.user();
    if (user !== undefined) {
      const opened = outbox.open(user, session.sitting);
      void pageMemory.open(user.id, session.sitting);
      await copy.refresh(user, session.sitting);
      await opened;
    }
  }

  return {
    session,
    outbox,
    copy,
    /** Which photos were lost with the page. */
    unsentNote: injector.get(UnsentNote),
    clock: injector.get(PhoneClock),
    records: injector.get(ServiceRecordsApi),
    appointments: injector.get(AppointmentsApi),
    files: injector.get(FilesApi),
    documents: injector.get(DocumentsApi),
    follow,
    /** With the password, for which everybody goes where there is a signal. */
    async signIn(user: CurrentUser): Promise<void> {
      const { reachable, loses, delays } = server;
      server.know(user);
      Object.assign(server, { reachable: true, loses: () => false, delays: () => undefined });
      const signingIn = session.signIn({ email: user.email, password: 'o parola lunga' });
      Object.assign(server, { reachable, loses, delays });
      await signingIn;
      await follow();
    },
    /** A page has asked for something and heard nothing, so nobody tries in vain. */
    async goToCellar(): Promise<void> {
      server.reachable = false;
      await copy.unheard(true);
    },
    comeBack(): void {
      server.reachable = true;
      copy.heard();
      outbox.wake();
    },
    /** The phone stops it. Nothing of it goes on, and nothing is tidied up. */
    kill(): void {
      if (!isDead) {
        isDead = true;
        outbox.close();
        if (folders === undefined) {
          // The real ones write nothing any more after this.
          injector.destroy();
        }
      }
    },
  };
}

export type WorkApp = Awaited<ReturnType<typeof openWorkApp>>;
