import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  WritableSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { loader } from '../../core/api/loader';
import { SearchResults } from '../../core/api/models';
import { SearchApi } from '../../core/api/search-api';
import { Formats } from '../../core/i18n/formats';
import { plain } from '../../core/i18n/plain';
import { TextKey } from '../../core/i18n/text-key';
import { ListSearches } from '../../core/layout/list-searches';
import { Menu } from '../../core/layout/menu';
import { Suggestions } from '../combobox/suggestions';
import { toLine } from '../forms/validators';
import { Plate } from '../plate/plate';
import { Scannable } from '../scan/scannable';
import { ShortCopy } from '../signal-line/short-copy';

/** The API does not search for less. */
const SHORTEST = 2;

interface Result {
  readonly address: string;
  readonly index: number;
  /** Of a page of the app. */
  readonly icon?: string;
  /** The car it is about. A plate says more than any name. */
  readonly plate?: string;
  readonly title: string;
  readonly detail?: string;
}

interface Group {
  readonly heading: TextKey;
  readonly results: readonly Result[];
}

/**
 * Finds vehicles, customers and work from anywhere, and on a phone the pages that its menu has no room for. What is typed can be a name or a phone number, so it goes
 * nowhere but into the request: not into the address, the title or the storage of the browser.
 */
@Component({
  selector: 'app-search-everything',
  imports: [IonIcon, Plate, RouterLink, Scannable],
  templateUrl: './search-everything.html',
  styleUrl: './search-everything.css',
  host: { role: 'search', '[class.over]': 'over()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchEverything extends Suggestions<Result> implements OnInit {
  /** Shows the results over the page as long as someone is searching. Otherwise they are the page. */
  readonly over = input(false);

  private readonly router = inject(Router);
  private readonly searchApi = inject(SearchApi);
  private readonly formats = inject(Formats);
  private readonly menu = inject(Menu);

  /** Long enough to be searched for. */
  protected readonly ready = computed(() => toLine(this.text()).length >= SHORTEST);
  protected readonly found = loader(
    () => {
      const search = toLine(this.search());
      return this.open() && this.ready() && search.length >= SHORTEST ? search : undefined;
    },
    (search) => this.searchApi.find(search),
    // The last results stay until the next ones are here, so that the list does not jump.
    () => true,
  );

  /** On a desktop they are all in the menu next to it. Nobody has to be asked for them, so they follow each letter. */
  private readonly pages = computed(() => {
    const typed = plain(toLine(this.text()));
    return this.over()
      ? []
      : this.menu
          .behindAccount()
          .filter(({ name }) => ` ${plain(this.t(name))}`.includes(` ${typed}`));
  });

  protected readonly groups = computed((): Group[] => {
    if (!this.ready()) {
      return [];
    }
    const nothing: SearchResults = { vehicles: [], customers: [], serviceRecords: [] };
    const results = this.found.data() ?? nothing;
    let index = 0;
    const place = (result: Omit<Result, 'index'>): Result => ({ ...result, index: index++ });
    const groups: Group[] = [
      {
        heading: 'search.vehicles',
        results: results.vehicles.map(({ id, licensePlate, brand, model, customerName }) =>
          place({
            address: `/vehicles/${id}`,
            plate: licensePlate,
            title: `${brand} ${model}`,
            detail: customerName,
          }),
        ),
      },
      {
        heading: 'search.customers',
        results: results.customers.map(({ id, name, phone }) =>
          place({ address: `/customers/${id}`, title: name, detail: phone }),
        ),
      },
      {
        heading: 'search.work',
        results: results.serviceRecords.map(({ id, vehicle, serviceDate, description }) =>
          place({
            address: `/service-records/${id}`,
            plate: vehicle.licensePlate,
            title: description,
            detail: this.formats.day(serviceDate),
          }),
        ),
      },
      {
        heading: 'search.pages',
        results: this.pages().map(({ address, name, icon }) =>
          place({ address, icon, title: this.t(name) }),
        ),
      },
    ];
    return groups.filter((group) => group.results.length > 0);
  });
  protected readonly items = computed(() => this.groups().flatMap(({ results }) => results));

  constructor() {
    super();
    addIcons({ searchOutline });
  }

  ngOnInit(): void {
    if (!this.over()) {
      this.show();
    }
  }

  private readonly shortCopy = inject(ShortCopy);

  protected override startingText(): WritableSignal<string> {
    return inject(ListSearches).everything;
  }

  protected override hint(): string | undefined {
    return this.ready() ? undefined : this.t('search.hint');
  }

  protected describe(count: number): string {
    return count === 0
      ? `${this.t('search.none')} ${this.shortCopy.note()}`.trimEnd()
      : this.t('search.found', { found: this.texts.count('count.results', count) });
  }

  protected take(index: number): void {
    const { address } = this.items()[index];
    this.chosen();
    void this.router.navigateByUrl(address);
  }

  /** On its own page the text waits for whoever comes back. */
  protected chosen(): void {
    if (this.over()) {
      this.text.set('');
      this.close();
    }
  }

  protected override close(): void {
    if (this.over()) {
      super.close();
    }
  }

  protected override press(event: KeyboardEvent): void {
    const isLost = this.found.problem() !== undefined && this.active() === undefined;
    if (event.key === 'Enter' && isLost) {
      event.preventDefault();
      this.found.reload();
    } else {
      super.press(event);
    }
  }
}
