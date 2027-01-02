import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loader } from '../../core/api/loader';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ProblemMessage } from '../../shared/message/problem-message';
import { AdminClient } from './admin-client';
import { FEATURE_TEXTS } from './feature-texts';

const FEATURES = Object.keys(FEATURE_TEXTS);

/** What is switched off for everybody, since when and why. Nobody else reminds the admins to switch it on again. */
@Component({
  selector: 'app-feature-list',
  imports: [ProblemMessage, RouterLink],
  template: `
    <h2>{{ t('admin.switches') }}</h2>
    @if (features.problem(); as problem) {
      <app-problem-message [problem]="problem" (retry)="features.reload()" />
    } @else if (features.data(); as features) {
      <ul>
        @for (state of features; track state.feature) {
          <li>
            <a [routerLink]="['/admin/features', state.feature]">
              <strong>{{ t(texts[state.feature].name) }}</strong>
              @if (state.enabled) {
                <span>{{ t('admin.on') }}</span>
              } @else {
                <!-- It is on until somebody switches it off, so there is a change. -->
                @let change = state.changes[0];
                <span class="off numeric">
                  {{ t('admin.offSince', { moment: formats.moment(change.changedAt) }) }}
                </span>
                <span class="why">{{ change.reason }}</span>
              }
            </a>
          </li>
        }
      </ul>
    } @else {
      <ul aria-hidden="true">
        @for (feature of all; track feature) {
          <li class="waiting"><span class="skeleton"></span></li>
        }
      </ul>
    }
  `,
  styleUrl: './feature-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeatureList {
  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  private readonly client = inject(AdminClient);

  protected readonly texts = FEATURE_TEXTS;
  protected readonly all = FEATURES;
  protected readonly features = loader(
    () => true,
    () => this.client.features(),
  );
}
