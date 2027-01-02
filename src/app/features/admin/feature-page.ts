import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { reason, required, toLine } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { AdminClient } from './admin-client';
import { FEATURE_TEXTS } from './feature-texts';

/** One thing that can be switched off for everybody and on again, for a reason, and who did so before. */
@Component({
  selector: 'app-feature-page',
  imports: [
    Field,
    FieldControl,
    FormActions,
    Message,
    Notice,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
  ],
  templateUrl: './feature-page.html',
  // The form looks like the one about a shop.
  styleUrls: ['./shop-step.css', './feature-page.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeaturePage {
  /** From the address, so it may be anything. */
  readonly feature = input.required<string>();

  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  private readonly client = inject(AdminClient);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly all = loader(
    () => true,
    () => this.client.features(),
  );
  protected readonly state = computed(() =>
    this.all.data()?.find(({ feature }) => feature === this.feature()),
  );
  protected readonly texts = computed(() => {
    const state = this.state();
    return state && FEATURE_TEXTS[state.feature];
  });
  protected readonly heading = computed(() => this.t(this.texts()?.name ?? 'admin.switches'));
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/admin'),
    name: this.t('admin.platform'),
  }));

  protected readonly form = inject(NonNullableFormBuilder).group({
    reason: ['', [required, reason]],
  });
  private readonly saveForm = viewChild(SaveForm);
  /** What is on the screen has just been loaded again, so it may be off by now, or on. */
  protected readonly renewed = signal(false);

  constructor() {
    effect(() => {
      const typed = this.client.reasons.get(this.feature());
      untracked(() => {
        this.form.controls.reason.setValue(typed ?? '');
      });
    });
    this.form.controls.reason.valueChanges.subscribe((text) => {
      this.client.reasons.set(this.feature(), text);
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const state = this.state();
    if (state === undefined) {
      return;
    }
    const enabled = !state.enabled;
    const body = { enabled, reason: toLine(this.form.getRawValue().reason) };
    await firstValueFrom(this.client.switchFeature(state.feature, body));
    this.form.markAsPristine();
    this.client.reasons.delete(state.feature);
    const done = this.t(enabled ? 'admin.switchedOn' : 'admin.switchedOff', {
      name: this.heading(),
    });
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(done);
  };

  /** An answer got lost. The reason stays. */
  protected reload(): void {
    this.renewed.set(true);
    this.saveForm()?.forget();
    this.all.reload();
  }
}
