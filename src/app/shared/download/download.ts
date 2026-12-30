import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { downloadOutline } from 'ionicons/icons';
import { firstValueFrom, Observable } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { Explained, ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Notice } from '../notice/notice';
import { FileSaver } from './file-saver';

/** A button that fetches a file, with what went wrong below it. */
@Component({
  selector: 'app-download',
  imports: [IonIcon, Notice],
  template: `
    <button
      class="button button-quiet"
      type="button"
      [attr.aria-disabled]="fetching.busy() || null"
      (click)="fetch()"
    >
      <ion-icon name="download-outline" aria-hidden="true" />
      {{ fetching.busy() ? t('download.busy') : label() }}
    </button>
    <p class="visually-hidden" role="status">{{ state() }}</p>
    @if (fetching.problem(); as problem) {
      <app-notice>{{ problemTexts.describe(problem, explained()) }}</app-notice>
    }
  `,
  styleUrl: './download.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Download {
  readonly label = input.required<string>();
  readonly fileName = input.required<string>();
  readonly file = input.required<() => Observable<Blob>>();
  readonly explained = input<Explained>({});

  protected readonly t = inject(Texts).t;
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly fetching = new Attempt({ explained: this.explained });
  private readonly fileSaver = inject(FileSaver);
  private readonly fetched = signal<string | undefined>(undefined);
  protected readonly state = computed(() => {
    if (this.fetching.busy()) {
      return this.t('download.busy');
    }
    const name = this.fetched();
    return name === undefined ? '' : this.t('download.done', { name });
  });

  constructor() {
    addIcons({ downloadOutline });
  }

  protected async fetch(): Promise<void> {
    this.fetched.set(undefined);
    await this.fetching.run(async () => {
      const name = this.fileName();
      const file = await firstValueFrom(this.file()());
      if (await this.fileSaver.save(file, name)) {
        this.fetched.set(name);
      }
    });
  }
}
