import {
  afterNextRender,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormGroup, FormGroupDirective } from '@angular/forms';
import { Attempt, Work } from '../../core/api/attempt';
import { FieldError } from '../../core/api/models';
import { Problem } from '../../core/api/problem';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { FormFields } from './form-fields';

/**
 * What happens when any form is sent: mistakes are shown and the first one gets the focus, a second tap
 * is ignored and the fieldsets take no input while the first is under way, and what the server refuses
 * lands next to its field.
 */
@Directive({ selector: 'form[appSaveForm]', providers: [FormFields] })
export class SaveForm {
  /** Sends the form and leaves the page. Throws if the server refuses. */
  readonly appSaveForm = input.required<Work>();

  /** What the server had against it when a phone sent it, long after the form was closed. */
  readonly refused = input<Problem>();

  private readonly form = inject(FormGroupDirective);
  private readonly fields = inject(FormFields);
  private readonly element = inject<ElementRef<HTMLFormElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly page = inject(DestroyRef);
  private readonly unsavedChanges = inject(UnsavedChanges);
  /** Leaving a form means agreeing that its text is lost. */
  private readonly attempt = new Attempt({ endsWithPage: true });

  readonly busy = this.attempt.busy;
  /** What went wrong and does not belong to a field. */
  readonly problem = this.attempt.problem;
  /**
   * True if the form is still here after it was saved, because the next page did not open. It has the old
   * version, so it must not be sent again.
   */
  readonly saved = signal(false);

  constructor() {
    this.form.ngSubmit.pipe(takeUntilDestroyed()).subscribe(() => void this.submit());
    effect(() => {
      const mistakes = this.refused()?.fieldErrors ?? [];
      if (mistakes.length > 0) {
        // The fields have to be there, and filled.
        afterNextRender(
          () => {
            this.mark(mistakes);
          },
          { injector: this.injector },
        );
      }
    });
  }

  /** The page has found out by itself what the problem was about, and stays open. */
  forget(): void {
    this.attempt.forget();
  }

  private async submit(): Promise<void> {
    if (this.busy() || this.saved()) {
      return;
    }
    const { control: form } = this.form;
    // Errors from the server stay until a field changes. Their cause may be gone, so ask again.
    checkAgain(form);
    this.attempt.forget();
    if (form.valid) {
      await this.send(form);
      this.placeFieldErrors(form);
    }
    if (form.invalid && !this.page.destroyed) {
      afterNextRender(
        () => {
          const mistake = '[aria-invalid="true"], [data-mistake]';
          this.element.querySelector<HTMLElement>(mistake)?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  /** A correction typed by now would miss the request, and the app would still say that it is saved. */
  private async send(form: FormGroup): Promise<void> {
    const fieldsets = this.element.querySelectorAll('fieldset');
    const focused = document.activeElement;
    fieldsets.forEach((fieldset) => (fieldset.disabled = true));
    const save = this.attempt
      .run((pageOpen) => this.appSaveForm()(() => pageOpen() && !this.unsavedChanges.letGo()))
      .then(() => this.problem() === undefined);
    this.unsavedChanges.during(save);
    // A page marks its form as pristine once it is saved. Signing in, for one, saves nothing.
    this.saved.set((await save) && form.pristine);
    fieldsets.forEach((fieldset) => (fieldset.disabled = this.saved()));
    // The browser takes the focus from a field that is disabled, as after Enter.
    if (document.activeElement === document.body && focused instanceof HTMLElement) {
      focused.focus();
    }
  }

  private placeFieldErrors(form: FormGroup): void {
    const errors = this.problem()?.fieldErrors ?? [];
    const unplaced = errors.filter((error) => !this.place(error, form));
    if (errors.length > 0 && unplaced.length === 0) {
      this.attempt.forget();
    }
  }

  private mark(mistakes: readonly FieldError[]): void {
    const { control: form } = this.form;
    for (const mistake of mistakes) {
      const control = find(form, mistake.field);
      // Nobody has typed here yet, and a field shows its mistakes only after that.
      control?.markAsTouched();
      control?.markAsDirty();
      this.place(mistake, form);
    }
  }

  /** Not everything that is sent has a field that could say what is wrong with it. */
  private place({ field, code }: FieldError, form: FormGroup): boolean {
    const control = find(form, field);
    if (control === undefined || !this.fields.isShown(control)) {
      return false;
    }
    control.setErrors({ [code]: true });
    return true;
  }
}

function checkAgain(control: AbstractControl): void {
  if (control instanceof FormGroup || control instanceof FormArray) {
    Object.values(control.controls as Record<string, AbstractControl>).forEach(checkAgain);
  }
  control.updateValueAndValidity({ onlySelf: true });
}

/**
 * Finds what the API calls `lines[2].quantity`. What is disabled is not sent, so it does not count.
 */
function find(form: AbstractControl, field: string): AbstractControl | undefined {
  return field
    .split(/[.[\]]+/)
    .filter(Boolean)
    .reduce<AbstractControl | undefined>((parent, name) => {
      if (parent instanceof FormArray) {
        return parent.controls.filter(({ enabled }) => enabled).at(Number(name));
      }
      return parent instanceof FormGroup
        ? (parent.controls as Partial<Record<string, AbstractControl>>)[name]
        : undefined;
    }, form);
}
