import { computed, inject, Injectable } from '@angular/core';
import { addIcons } from 'ionicons';
import {
  albumsOutline,
  barChartOutline,
  calendarOutline,
  callOutline,
  carOutline,
  clipboardOutline,
  peopleOutline,
  personOutline,
  storefrontOutline,
  timeOutline,
  todayOutline,
} from 'ionicons/icons';
import { Role } from '../api/models';
import { TextKey } from '../i18n/text-key';
import { Session } from '../session/session';
import { FIRST_PAGE } from './first-page';

export interface MenuEntry {
  readonly address: string;
  readonly name: TextKey;
  readonly icon: string;
  /** Left out for a page that is open to everyone. */
  readonly roles?: readonly Role[];
  /** A phone has room for four pages and the account. The others open from there, and from the search. */
  readonly onPhone?: true;
}

const OWNERS: readonly Role[] = ['OWNER'];

const ENTRIES: readonly MenuEntry[] = [
  { address: FIRST_PAGE, name: 'today.title', icon: 'today-outline', onPhone: true },
  { address: '/calendar', name: 'shell.calendar', icon: 'calendar-outline', onPhone: true },
  { address: '/vehicles', name: 'shell.vehicles', icon: 'car-outline', onPhone: true },
  { address: '/service-records', name: 'shell.work', icon: 'clipboard-outline', onPhone: true },
  { address: '/customers', name: 'shell.customers', icon: 'person-outline' },
  { address: '/due', name: 'due.title', icon: 'call-outline' },
  {
    address: '/reports',
    name: 'reports.title',
    icon: 'bar-chart-outline',
    roles: ['OWNER', 'READ_ONLY'],
  },
  { address: '/job-templates', name: 'templates.title', icon: 'albums-outline', roles: OWNERS },
  { address: '/team', name: 'shell.team', icon: 'people-outline', roles: OWNERS },
  { address: '/audit-log', name: 'log.title', icon: 'time-outline', roles: OWNERS },
  { address: '/shop', name: 'shell.shop', icon: 'storefront-outline' },
];

/** The pages that someone can go to from anywhere, in the order in which a day needs them. */
@Injectable({ providedIn: 'root' })
export class Menu {
  private readonly session = inject(Session);

  readonly all = computed(() => {
    const role = this.session.user()?.role;
    return ENTRIES.filter(({ roles }) => role !== undefined && (roles?.includes(role) ?? true));
  });
  /** Along the bottom of a phone. */
  readonly onPhone = computed(() => this.all().filter(({ onPhone }) => onPhone));
  /** What a phone has no room for there. */
  readonly behindAccount = computed(() => this.all().filter(({ onPhone }) => !onPhone));

  constructor() {
    addIcons({
      albumsOutline,
      barChartOutline,
      calendarOutline,
      callOutline,
      carOutline,
      clipboardOutline,
      peopleOutline,
      personOutline,
      storefrontOutline,
      timeOutline,
      todayOutline,
    });
  }
}
