import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom, Observable } from 'rxjs';
import { Attempt, Work } from '../../core/api/attempt';
import { AdminShop, ChangeShopStateRequest } from '../../core/api/models';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { reason, required, toLine } from '../../shared/forms/validators';
import { Notice } from '../../shared/notice/notice';
import { AdminClient } from './admin-client';
import { STATE_TEXTS } from './state-texts';

/** Something that an admin can do about a shop, for a reason that its owners will read. */
export interface Step {
  /** What a reason that was typed belongs to, so that it does not end up with something else. */
  readonly about: 'access' | 'messages';
  readonly title: TextKey;
  readonly meaning: TextKey;
  readonly button: TextKey;
  readonly done: TextKey;
  /** Takes something from the shop, and does not give it back. */
  readonly takes: boolean;
  readonly send: (
    client: AdminClient,
    id: string,
    body: ChangeShopStateRequest,
  ) => Observable<AdminShop>;
}

@Component({
  selector: 'app-shop-step',
  imports: [Field, FieldControl, FormActions, Notice, ReactiveFormsModule, SaveForm],
  template: `
    <form [formGroup]="form" [appSaveForm]="save">
      <fieldset>
        <legend>{{ t(step().title) }}</legend>
        @if (renewed()) {
          <app-notice kind="info">
            {{ t('admin.renewed', { state: t(stateTexts[shop().state]) }) }}
          </app-notice>
        }
        <p>{{ t(step().meaning) }}</p>
        <app-field [label]="t('admin.reason')" [hint]="t('admin.reasonHint')">
          <textarea class="control" formControlName="reason" appControl></textarea>
        </app-field>
      </fieldset>
      @if (loading.problem(); as problem) {
        <app-notice>{{ problemTexts.describe(problem) }}</app-notice>
      }
      <app-form-actions
        [docked]="false"
        [destructive]="step().takes"
        [label]="t(step().button)"
        [cancel]="back()"
        [answerLost]="t('admin.maybeDone')"
        (reload)="reload()"
      >
        <button class="link" type="button" (click)="reload()">{{ t('admin.look') }}</button>
      </app-form-actions>
    </form>
  `,
  styleUrl: './shop-step.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopStep {
  readonly shop = input.required<AdminShop>();
  readonly step = input.required<Step>();
  /** The address of the list. */
  readonly back = input.required<string>();
  /** The shop as it is now, if that had to be found out. */
  readonly found = output<AdminShop>();

  protected readonly t = inject(Texts).t;
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly client = inject(AdminClient);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly stateTexts = STATE_TEXTS;
  protected readonly form = inject(NonNullableFormBuilder).group({
    reason: ['', [required, reason]],
  });
  private readonly saveForm = viewChild(SaveForm);
  protected readonly loading = new Attempt({ endsWithPage: true });
  /** What is on the screen has just been loaded again, so the state may be another one than before. */
  protected readonly renewed = signal(false);

  constructor() {
    effect(() => {
      const typed = this.client.reasons.get(this.key());
      untracked(() => {
        this.form.controls.reason.setValue(typed ?? '');
      });
    });
    this.form.controls.reason.valueChanges.subscribe((text) => {
      this.client.reasons.set(this.key(), text);
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const { id, name, version } = this.shop();
    const { send, done } = this.step();
    const body = { reason: toLine(this.form.getRawValue().reason), version };
    await firstValueFrom(send(this.client, id, body));
    this.form.markAsPristine();
    this.client.reasons.delete(this.key());
    if (stillOpen()) {
      await this.visits.returnTo(this.back(), { replaceUrl: true });
    }
    await this.overlays.notify(this.t(done, { name }));
  };

  /** Someone else has changed the shop, or an answer got lost. The reason stays. */
  protected async reload(): Promise<void> {
    await this.loading.run(async (stillOpen) => {
      const shop = await firstValueFrom(this.client.shop(this.shop().id));
      if (stillOpen()) {
        this.found.emit(shop);
        this.renewed.set(true);
        this.saveForm()?.forget();
      }
    });
  }

  private key(): string {
    return `${this.shop().id} ${this.step().about}`;
  }
}
