import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { OUTBOX } from '../../core/device/outbox';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';

/** What someone else has not sent from this phone. Nobody learns who or what, but may make room. */
@Component({
  selector: 'app-others-waiting',
  template: `
    @if (count(); as count) {
      <p>{{ t('outbox.others', { count }) }}</p>
      <button class="button button-danger" type="button" (click)="discard()">
        {{ t('outbox.discardOthers') }}
      </button>
    }
  `,
  styleUrl: './others-waiting.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OthersWaiting {
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly outbox = inject(OUTBOX);
  private readonly overlays = inject(Overlays);

  protected readonly count = computed(() => {
    const others = this.outbox?.others() ?? 0;
    return others === 0 ? undefined : this.texts.count('count.unsent', others);
  });

  protected async discard(): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('outbox.discardOthersTitle'),
      text: this.t('outbox.discardOthersText', { count: this.count() ?? '' }),
      confirm: this.t('outbox.discardOthers'),
      destructive: true,
    });
    if (confirmed) {
      await this.outbox?.discardOthers();
    }
  }
}
