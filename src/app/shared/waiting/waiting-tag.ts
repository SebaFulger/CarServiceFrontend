import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Texts } from '../../core/i18n/texts';

/** Marks what is saved on the phone and has yet to be sent. */
@Component({
  selector: 'app-waiting-tag',
  template: '{{ t("outbox.tag") }}',
  styleUrl: './waiting-tag.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingTag {
  protected readonly t = inject(Texts).t;
}
