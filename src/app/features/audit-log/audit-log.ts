import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuditLogApi } from '../../core/api/audit-log-api';
import { listLoader, loader } from '../../core/api/loader';
import {
  AuditAction,
  AuditChange,
  AuditEntry,
  AuditField,
  AuditQuery,
  AuditSubject,
} from '../../core/api/models';
import { UsersApi } from '../../core/api/users-api';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { WaysBack } from '../../core/layout/ways-back';
import { colleagueOptions } from '../../shared/filters/colleague-options';
import { Filters } from '../../shared/filters/filters';
import { readPeriod } from '../../shared/filters/period';
import { SelectFilter } from '../../shared/filters/select-filter';
import { toOptionalLine } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { LogWords } from './log-words';

/** What an owner can look for. */
const KINDS: readonly { readonly action: AuditAction; readonly text: TextKey }[] = [
  { action: 'CREATED', text: 'log.kind.created' },
  { action: 'UPDATED', text: 'log.kind.updated' },
  { action: 'DELETED', text: 'log.kind.deleted' },
  { action: 'ARCHIVED', text: 'log.kind.archived' },
  { action: 'RESTORED', text: 'log.kind.restored' },
  { action: 'ERASED', text: 'log.kind.erased' },
  { action: 'MILEAGE_OVERRIDDEN', text: 'log.kind.mileage' },
  { action: 'CUSTOMER_CHANGED', text: 'log.kind.owner' },
  { action: 'CUSTOMER_CORRECTED', text: 'log.kind.ownerCorrected' },
  { action: 'EXPORTED', text: 'log.kind.exported' },
  { action: 'SIGNED_IN', text: 'log.kind.signedIn' },
  { action: 'PASSWORD_CHANGED', text: 'log.kind.password' },
  { action: 'EMAIL_CHANGED', text: 'log.kind.email' },
  { action: 'INVITATION_ACCEPTED', text: 'log.kind.joined' },
  { action: 'CLOSED', text: 'log.kind.closed' },
  { action: 'SUSPENDED', text: 'log.kind.suspended' },
  { action: 'REACTIVATED', text: 'log.kind.reactivated' },
  { action: 'MESSAGES_BLOCKED', text: 'log.kind.blockedMessages' },
  { action: 'MESSAGES_ALLOWED', text: 'log.kind.allowedMessages' },
];

/** The pages of what the log is about. */
const PAGES: Partial<Record<AuditSubject, { readonly path: string; readonly name: TextKey }>> = {
  USER: { path: '/team', name: 'colleague.editTitle' },
  CUSTOMER: { path: '/customers', name: 'customer.title' },
  VEHICLE: { path: '/vehicles', name: 'vehicle.title' },
  SERVICE_RECORD: { path: '/service-records', name: 'workSheet.title' },
  JOB_TEMPLATE: { path: '/job-templates', name: 'templateForm.editTitle' },
};

/** Who did what in the shop, and when. */
@Component({
  selector: 'app-audit-log',
  imports: [
    Filters,
    Message,
    NgTemplateOutlet,
    Page,
    Pager,
    ProblemMessage,
    ResultCount,
    RouterLink,
    SelectFilter,
  ],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditLog {
  /** All of these are bound to the address. */
  readonly subjectId = input<string>();
  readonly userId = input<string>();
  readonly action = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly page = input<string>();

  protected readonly wide = inject(Viewport).wide;
  private readonly waysBack = inject(WaysBack);
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  protected readonly words = inject(LogWords);
  protected readonly listAddress = inject(ListAddress);
  private readonly auditLogApi = inject(AuditLogApi);
  private readonly usersApi = inject(UsersApi);

  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);
  protected readonly kinds = computed(() =>
    KINDS.map(({ action, text }) => ({ id: action, name: this.t(text) })),
  );
  protected readonly days = computed(() => readPeriod(this.from(), this.to()));
  /** Anyone may have edited the address, and the API refuses an action that it does not know. */
  protected readonly kind = computed(
    () => KINDS.find(({ action }) => action === this.action())?.action,
  );

  protected readonly entries = listLoader(
    (): AuditQuery => ({
      ...this.days(),
      subjectId: toOptionalLine(this.subjectId() ?? ''),
      userId: toOptionalLine(this.userId() ?? ''),
      action: this.kind(),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.auditLogApi.list(query),
  );
  protected readonly team = loader(
    () => 'team',
    () => this.usersApi.wholeTeam(),
  );
  /** Whoever the address names is always there, or a part of the log would look like all of it. */
  protected readonly people = computed(() => {
    const people = colleagueOptions(this.team.data(), this.t);
    const chosen = this.userId();
    if (chosen && !people.some(({ id }) => id === chosen)) {
      people.push({ id: chosen, name: this.nameOf(chosen) });
    }
    return people;
  });

  protected readonly filterCount = computed(() => {
    const { from, to } = this.days();
    return [from ?? to, this.userId(), this.kind()].filter(Boolean).length;
  });
  protected readonly narrowed = computed(() => this.filterCount() > 0 || !!this.subjectId());

  /** Phones have no room for the log in the menu, so there it opens from the account page. */
  protected readonly back = computed(() => {
    const entry = this.subjectId() ? this.entries.data()?.items.at(0) : undefined;
    const page = entry && PAGES[entry.subject];
    if (entry !== undefined && page !== undefined) {
      return { address: `${page.path}/${entry.subjectId}`, name: this.t(page.name) };
    }
    return this.waysBack.fromMenu();
  });

  /** Who worked on something is only an id in the log. Those who have left may still have done something here. */
  protected readonly nameOf = (id: string): string =>
    this.team.data()?.items.find((colleague) => colleague.id === id)?.fullName ??
    this.entries.data()?.items.find(({ user }) => user?.id === id)?.user?.fullName ??
    this.t('work.someone');

  /** Where to see it, unless this very entry says that it is gone. Signing in leads nowhere. */
  protected linkTo({ action, subject, subjectId, user, changes }: AuditEntry): string | undefined {
    if (subject === 'ATTACHMENT' || subject === 'SHARE_LINK') {
      return this.linkToPlace(changes);
    }
    const page = PAGES[subject];
    const gone = action === 'DELETED' || action === 'ERASED';
    const nothingToSee = gone || subjectId === user?.id;
    return page === undefined || nothingToSee ? undefined : `${page.path}/${subjectId}`;
  }

  /** Files and share links have no page of their own. They are, or were, with a job or a vehicle. */
  private linkToPlace(changes: readonly AuditChange[]): string | undefined {
    const idOf = (field: AuditField) => {
      const change = changes.find((candidate) => candidate.field === field);
      return change?.after ?? change?.before;
    };
    const work = idOf('serviceRecordId');
    const vehicle = idOf('vehicleId');
    return work ? `/service-records/${work}` : vehicle && `/vehicles/${vehicle}`;
  }

  protected showAll(): void {
    this.listAddress.show({
      subjectId: undefined,
      userId: undefined,
      action: undefined,
      from: undefined,
      to: undefined,
    });
  }
}
