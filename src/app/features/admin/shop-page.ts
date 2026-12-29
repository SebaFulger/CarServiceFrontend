import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Attempt, Work } from '../../core/api/attempt';
import { AdminShop, ShopState } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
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
import { Page } from '../../shared/page/page';
import { AdminClient } from './admin-client';
import { STATE_TEXTS } from './state-texts';

/** What can be done about a shop in each state. */
const STEPS: Record<
  ShopState,
  { title: TextKey; about: TextKey; button: TextKey; done: TextKey; suspends: boolean }
> = {
  ACTIVE: {
    title: 'admin.suspend',
    about: 'admin.suspendAbout',
    button: 'admin.suspend',
    done: 'admin.suspendDone',
    suspends: true,
  },
  SUSPENDED: {
    title: 'admin.reopen',
    about: 'admin.reopenAbout',
    button: 'admin.reopen',
    done: 'admin.reopenDone',
    suspends: false,
  },
  CLOSED: {
    title: 'admin.reopenClosed',
    about: 'admin.reopenClosedAbout',
    button: 'admin.reopenClosed',
    done: 'admin.reopenDone',
    suspends: false,
  },
};

/** One shop as far as an admin may know it, and the one thing they can do: lock it out or let it back in. */
@Component({
  selector: 'app-shop-page',
  imports: [Field, FieldControl, FormActions, Notice, Page, ReactiveFormsModule, SaveForm],
  templateUrl: './shop-page.html',
  styleUrl: './shop-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopPage {
  readonly id = input.required<string>();

  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly client = inject(AdminClient);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly stateTexts = STATE_TEXTS;
  protected readonly shop = linkedSignal<AdminShop | undefined>(() => this.client.shop(this.id()));
  protected readonly step = computed(() => STEPS[this.shop()?.state ?? 'ACTIVE']);
  protected readonly facts = computed((): { name: TextKey; value: string }[] => {
    const shop = this.shop();
    if (shop === undefined) {
      return [];
    }
    const { formats, t } = this;
    const { closedAt, lastSignInAt } = shop;
    return [
      { name: 'admin.state', value: t(STATE_TEXTS[shop.state]) },
      { name: 'admin.created', value: formats.dayOf(shop.createdAt) },
      ...(closedAt ? [{ name: 'admin.closedAt' as const, value: formats.dayOf(closedAt) }] : []),
      {
        name: 'admin.lastSignIn',
        value: lastSignInAt ? formats.dayOf(lastSignInAt) : t('admin.never'),
      },
      { name: 'admin.users', value: formats.whole(shop.users) },
      { name: 'admin.customers', value: formats.whole(shop.customers) },
      { name: 'admin.vehicles', value: formats.whole(shop.vehicles) },
      { name: 'admin.jobs', value: formats.whole(shop.serviceRecords) },
      { name: 'admin.files', value: formats.fileSize(shop.storedBytes) },
    ];
  });
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/admin'),
    name: this.t('admin.shops'),
  }));

  protected readonly form = inject(NonNullableFormBuilder).group({
    reason: ['', [required, reason]],
  });
  private readonly saveForm = viewChild(SaveForm);
  protected readonly loading = new Attempt({ endsWithPage: true });
  /** What is on the screen has just been loaded again, so the state may be another one than before. */
  protected readonly renewed = signal(false);

  constructor() {
    const router = inject(Router);
    effect(() => {
      // After a reload nobody knows the shop any more, only its id is still in the address.
      if (this.shop() === undefined) {
        void router.navigateByUrl('/admin', { replaceUrl: true });
      }
      this.form.controls.reason.setValue(this.client.reasons.get(this.id()) ?? '');
    });
    this.form.controls.reason.valueChanges.subscribe((text) => {
      this.client.reasons.set(this.id(), text);
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const shop = this.shop();
    if (shop === undefined) {
      return;
    }
    const { suspends, done } = this.step();
    const body = { reason: toLine(this.form.getRawValue().reason), version: shop.version };
    await firstValueFrom(
      suspends ? this.client.suspend(shop.id, body) : this.client.reactivate(shop.id, body),
    );
    this.form.markAsPristine();
    this.client.reasons.delete(shop.id);
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t(done, { name: shop.name }));
  };

  /** Someone else has changed the shop, or an answer got lost. The reason stays. */
  protected async reload(): Promise<void> {
    await this.loading.run(async (stillOpen) => {
      const shop = this.shop();
      const found = shop && (await firstValueFrom(this.client.reload(shop)));
      if (stillOpen()) {
        this.shop.set(found);
        this.renewed.set(true);
        this.saveForm()?.forget();
      }
    });
  }
}
