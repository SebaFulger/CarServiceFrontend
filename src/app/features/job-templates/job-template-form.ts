import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Attempt, Work } from '../../core/api/attempt';
import { JobTemplatesApi } from '../../core/api/job-templates-api';
import { loader } from '../../core/api/loader';
import { JobTemplate } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import {
  intervalControls,
  IntervalFields,
  readInterval,
  writeInterval,
} from '../../shared/forms/interval-fields';
import { readAmount, valueOf } from '../../shared/forms/numbers';
import { SaveForm } from '../../shared/forms/save-form';
import {
  maxLength,
  maxTextLength,
  required,
  toLine,
  toOptionalLine,
} from '../../shared/forms/validators';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { LineEditor } from '../../shared/work-lines/line-editor';
import { WorkLines } from '../../shared/work-lines/work-lines';

/** Prepares a usual job, or changes the one in the address. Work that was filled in from it stays as it is. */
@Component({
  selector: 'app-job-template-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    IntervalFields,
    ItemActions,
    Notice,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
    WorkLines,
  ],
  templateUrl: './job-template-form.html',
  styleUrl: './job-template-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobTemplateForm {
  /** Left out for a new one. */
  readonly id = input<string>();

  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  private readonly formats = inject(Formats);
  private readonly templatesApi = inject(JobTemplatesApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly nameMessages: FieldMessages = { TAKEN: 'problem.templateNameTaken' };
  protected readonly lines = new LineEditor({ priceOptional: true });
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    name: ['', [required, maxLength(120)]],
    description: ['', maxTextLength(4000)],
    warrantyNote: ['', maxLength(200)],
    maintenance: this.builder.group(intervalControls()),
    lines: this.lines.array,
  });

  protected readonly template = loader(this.id, (id) => this.templatesApi.get(id));
  protected readonly deletion = new Attempt();
  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/job-templates'),
    name: this.t('templates.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const template = this.template.data();
      // Nothing else may fill the form again, such as another language for the numbers.
      untracked(() => {
        if (template !== undefined) {
          const { name, description, warrantyNote, lines, maintenance } = template;
          this.form.reset({
            name,
            description,
            warrantyNote,
            maintenance: writeInterval(maintenance, this.formats),
          });
          this.lines.reset(lines);
        }
      });
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const typed = this.form.getRawValue();
    const request = {
      name: toLine(typed.name),
      description: typed.description.trim() || undefined,
      warrantyNote: toOptionalLine(typed.warrantyNote),
      maintenance: readInterval(typed.maintenance),
      lines: this.lines.read((price) =>
        price.trim() === '' ? undefined : valueOf(readAmount(price, this.formats.groupMark())),
      ),
    };
    const template = this.template.data();
    const { name } = await firstValueFrom(
      template === undefined
        ? this.templatesApi.create(request)
        : this.templatesApi.update(template.id, { ...request, version: template.version }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t('templateForm.saved', { name }));
  };

  protected async delete({ id, name }: JobTemplate): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('templateForm.deleteTitle', { name }),
      text: this.t('templateForm.deleteText'),
      confirm: this.t('templateForm.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.deletion.run(async (stillOpen) => {
        await firstValueFrom(this.templatesApi.delete(id));
        this.form.markAsPristine();
        if (stillOpen()) {
          await this.visits.returnTo(this.back().address, { replaceUrl: true });
        }
        await this.overlays.notify(this.t('templateForm.deleted', { name }));
      });
    }
  }
}
