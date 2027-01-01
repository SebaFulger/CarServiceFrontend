import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { arrival } from '../../core/api/arrival';
import { Attempt } from '../../core/api/attempt';
import { Available } from '../../core/api/available';
import { FilesApi } from '../../core/api/files-api';
import { Shop } from '../../core/api/models';
import { passesByItself } from '../../core/api/problem';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { prepareLogo } from '../../shared/attachments/prepare';
import { Notice } from '../../shared/notice/notice';

/** The picture at the top of every report, and what an owner can do with it. */
@Component({
  selector: 'app-shop-logo',
  imports: [Notice],
  template: `
    @if (shop().logoUrl; as url) {
      <img [src]="url" [alt]="t('shop.logoOf', { shop: shop().name })" (error)="addressEnded()" />
    } @else {
      <p>{{ t('shop.missing') }}</p>
    }
    @if (session.isOwner()) {
      <div class="ways">
        @if (available.uploads()) {
          <button
            class="button button-quiet"
            type="button"
            [attr.aria-disabled]="change.busy() || null"
            (click)="change.busy() || picker.click()"
          >
            {{
              change.busy()
                ? t('shop.logoSaving')
                : t(shop().logoUrl ? 'shop.logoReplace' : 'shop.logoAdd')
            }}
          </button>
        }
        @if (shop().logoUrl) {
          <button
            class="button button-danger"
            type="button"
            [attr.aria-disabled]="change.busy() || null"
            (click)="remove()"
          >
            {{ t('shop.logoDelete') }}
          </button>
        }
      </div>
      <input
        #picker
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        (change)="choose(picker)"
      />
      <p class="hint">{{ t(available.uploads() ? 'shop.logoHint' : 'shop.logoOff') }}</p>
      @if (mistake(); as mistake) {
        <app-notice>
          {{ mistake }}
          @if (unsent(); as logo) {
            <button class="link" type="button" (click)="send(logo)">
              {{ t('action.retry') }}
            </button>
          }
        </app-notice>
      }
    }
  `,
  styleUrl: './shop-logo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopLogo {
  readonly shop = input.required<Shop>();
  /** The logo is another one, or its address does not work any more. */
  readonly changed = output();

  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  protected readonly available = inject(Available);
  private readonly filesApi = inject(FilesApi);
  private readonly overlays = inject(Overlays);
  private readonly problemTexts = inject(ProblemTexts);

  /** The general texts speak of photos, PDFs and long texts. */
  private readonly explained = computed(() => ({
    FILE_NOT_ACCEPTED: this.t('shop.logoNotAccepted'),
    PAYLOAD_TOO_LARGE: this.t('shop.logoTooLarge'),
    RATE_LIMITED: this.t('shop.logoBusy'),
  }));
  protected readonly change = new Attempt({ explained: this.explained });
  private readonly refused = signal<TextKey | undefined>(undefined);
  protected readonly mistake = computed(() => {
    const refused = this.refused();
    const problem = this.change.problem();
    if (refused !== undefined) {
      return this.t(refused);
    }
    return problem && this.problemTexts.describe(problem, this.explained());
  });
  private readonly prepared = signal<Blob | undefined>(undefined);
  /** The logo that may still be taken as it is, so nobody has to choose it once more. */
  protected readonly unsent = computed(() => {
    const problem = this.change.problem();
    return problem && passesByItself(problem) ? this.prepared() : undefined;
  });
  private asked = false;

  constructor() {
    if (this.session.isOwner()) {
      this.available.ask();
    }
  }

  /** An address works for five minutes, and the phone may have been locked before the picture was loaded. */
  protected addressEnded(): void {
    if (!this.asked) {
      this.asked = true;
      this.changed.emit();
    }
  }

  protected async choose(input: HTMLInputElement): Promise<void> {
    const chosen = input.files?.item(0);
    input.value = '';
    if (!chosen) {
      return;
    }
    this.refused.set(undefined);
    this.prepared.set(undefined);
    await this.change.run(async (stillOpen) => {
      const prepared = await prepareLogo(chosen);
      if ('refused' in prepared) {
        this.refused.set(prepared.refused);
        return;
      }
      this.prepared.set(prepared.file);
      await this.replace(prepared.file, stillOpen);
    });
  }

  protected async send(logo: Blob): Promise<void> {
    await this.change.run((stillOpen) => this.replace(logo, stillOpen));
  }

  protected async remove(): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('shop.logoDeleteTitle'),
      text: this.t('shop.logoDeleteText'),
      confirm: this.t('shop.logoDelete'),
      destructive: true,
    });
    if (confirmed) {
      this.refused.set(undefined);
      this.prepared.set(undefined);
      await this.change.run(async (stillOpen) => {
        await firstValueFrom(this.filesApi.deleteLogo());
        await this.settle(stillOpen(), 'shop.logoDeleted');
      });
    }
  }

  private async replace(logo: Blob, stillOpen: () => boolean): Promise<void> {
    await this.session.freshen();
    await arrival(this.filesApi.replaceLogo(logo), () => undefined);
    await this.settle(stillOpen(), 'shop.logoSaved');
  }

  private async settle(stillOpen: boolean, text: TextKey): Promise<void> {
    if (stillOpen) {
      this.asked = false;
      this.changed.emit();
    }
    await this.overlays.notify(this.t(text));
  }
}
