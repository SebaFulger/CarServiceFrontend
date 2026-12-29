import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';
import { JobTemplatesApi } from '../../core/api/job-templates-api';
import { loader } from '../../core/api/loader';
import { JobTemplate } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { Session } from '../../core/session/session';

/**
 * Offers the usual jobs of the shop to fill in a form with, one after the other if there are several to do.
 * Takes no room where there is nothing to offer.
 */
@Component({
  selector: 'app-template-picker',
  imports: [IonIcon, RouterLink],
  template: `
    @if (templates.problem()) {
      <p class="note" role="status">
        {{ t('templatePicker.failed') }}
        <button class="link" type="button" (click)="templates.reload()">
          {{ t('action.retry') }}
        </button>
      </p>
    } @else if (offered().length > 0) {
      <button
        #toggle
        class="button button-quiet toggle"
        type="button"
        aria-controls="usual-jobs"
        [attr.aria-expanded]="open()"
        (click)="open.set(!open())"
      >
        {{ t('templatePicker.open') }}
        <ion-icon
          [name]="open() ? 'chevron-up-outline' : 'chevron-down-outline'"
          aria-hidden="true"
        />
      </button>
      <ul id="usual-jobs" [hidden]="!open()">
        @for (template of offered(); track template.id) {
          <li>
            <button type="button" (click)="pick(template)">{{ template.name }}</button>
          </li>
        }
      </ul>
    } @else if (templates.data() && session.isOwner()) {
      <p class="note">
        {{ t('templatePicker.empty') }}
        <!-- In a new tab, because leaving this page would lose what was typed. -->
        <a class="link" routerLink="/job-templates" target="_blank">
          {{ t('templatePicker.toList') }}
        </a>
      </p>
    }
  `,
  styleUrl: './template-picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePicker {
  readonly picked = output<JobTemplate>();

  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly templatesApi = inject(JobTemplatesApi);

  protected readonly templates = loader(
    () => 'all',
    () => this.templatesApi.all(),
  );
  protected readonly offered = computed(() => this.templates.data()?.items ?? []);
  protected readonly open = signal(false);
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');

  constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline });
  }

  protected pick(template: JobTemplate): void {
    this.picked.emit(template);
    this.open.set(false);
    this.toggle()?.nativeElement.focus();
  }
}
