import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { Texts } from '../../core/i18n/texts';
import { UnsentNote } from './unsent-note';
import { Uploads } from './uploads';

interface Waiting {
  readonly address: string;
  readonly text: string;
}

/** Files that are not saved yet, for someone who is on another page than the one that shows them. */
@Component({
  selector: 'app-unsent-files',
  imports: [RouterLink],
  template: `
    <div role="status">
      @for (place of places(); track place.address) {
        <p class="numeric">
          {{ place.text }}
          <a class="link" [routerLink]="place.address">{{ t('files.see') }}</a>
        </p>
      }
    </div>
  `,
  styleUrl: './unsent-files.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnsentFiles {
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly uploads = inject(Uploads);
  private readonly note = inject(UnsentNote);
  private readonly router = inject(Router);
  private readonly here = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(({ urlAfterRedirects }) => pathOf(urlAfterRedirects)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly places = computed(() => {
    const places = new Map<string, Waiting>();
    for (const address of new Set(this.note.lostPages())) {
      const lost = this.note.lostPages().filter((page) => page === address).length;
      const files = this.texts.count('count.files', lost);
      places.set(address, { address, text: this.t('files.lostElsewhere', { files }) });
    }
    for (const { place } of this.uploads.unsent()) {
      const { address, plate } = place;
      const unsent = this.uploads.unsent().filter((upload) => upload.place.address === address);
      const files = this.texts.count('count.files', unsent.length);
      places.set(address, { address, text: this.t('files.unsentElsewhere', { files, plate }) });
    }
    return [...places.values()].filter(({ address }) => address !== this.here());
  });
}

function pathOf(address: string): string {
  return address.split(/[?#]/, 1)[0];
}
