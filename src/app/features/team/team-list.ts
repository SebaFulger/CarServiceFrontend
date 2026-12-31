import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { listLoader } from '../../core/api/loader';
import { User, UserQuery, UserSort } from '../../core/api/models';
import { UsersApi } from '../../core/api/users-api';
import { Formats } from '../../core/i18n/formats';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { WaysBack } from '../../core/layout/ways-back';
import { Session } from '../../core/session/session';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';
import { InvitationList } from './invitation-list';

const SORTS: SortOptions<UserSort> = {
  FULL_NAME: { text: 'team.name', direction: 'ASC' },
  CREATED_AT: { text: 'team.added', direction: 'DESC' },
};

@Component({
  selector: 'app-team-list',
  imports: [
    InvitationList,
    IonIcon,
    Page,
    Pager,
    ProblemMessage,
    ResultCount,
    RouterLink,
    RowLink,
    SortHeader,
  ],
  templateUrl: './team-list.html',
  styleUrl: './team-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamList {
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  protected readonly back = inject(WaysBack).fromMenu;
  protected readonly t = inject(Texts).t;
  private readonly session = inject(Session);
  private readonly usersApi = inject(UsersApi);
  private readonly listAddress = inject(ListAddress);

  protected readonly roleTexts = ROLE_TEXTS;
  protected readonly skeletonRows = [0, 1, 2, 3];

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'FULL_NAME', this.sort(), this.direction()),
  );
  protected readonly team = listLoader(
    (): UserQuery => ({ ...this.sorting(), page: pageIndex(this.page()), size: PAGE_SIZE }),
    (query) => this.usersApi.list(query),
  );

  constructor() {
    addIcons({ addOutline });
  }

  protected nameOf({ id, fullName }: User): string {
    return id === this.session.user()?.id ? this.t('team.you', { name: fullName }) : fullName;
  }

  protected sortBy(sort: UserSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }
}
