import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PageInfo } from '../pager/page-info';
import { ShortCopy } from './short-copy';

/** Stands where a list or a search ends. */
@Component({
  selector: 'app-short-copy-note',
  template: `
    @if (note(); as note) {
      <p>{{ note }}</p>
    }
  `,
  styleUrl: './short-copy-note.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShortCopyNote {
  /** Of a list with several pages, which ends on the last one. */
  readonly page = input<PageInfo>();

  private readonly shortCopy = inject(ShortCopy);
  protected readonly note = computed(() => {
    const page = this.page();
    const goesOn = page !== undefined && page.page + 1 < page.totalPages;
    return goesOn ? '' : this.shortCopy.note();
  });
}
