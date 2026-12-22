import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Directive,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormGroup, FormGroupDirective } from '@angular/forms';
import { FieldError } from '../../core/api/models';
import { Problem, toProblem } from '../../core/api/problem';

/**
 * What happens when any form is sent: mistakes are shown and the first one gets the focus, a second tap
 * is ignored while the first is under way, and what the server refuses lands next to its field.
 */
@Directive({ selector: 'form[appSaveForm]' })
export class SaveForm {
  /** Sends the form and leaves the page. Throws if the server refuses. */
  readonly appSaveForm = input.required<() => Promise<void>>();

  private readonly form = inject(FormGroupDirective);
  private readonly element = inject<ElementRef<HTMLFormElement>>(ElementRef).nativeElement;
  private readonly errorHandler = inject(ErrorHandler);
  private readonly injector = inject(Injector);
  private readonly saving = signal(false);
  private readonly refusal = signal<Problem | undefined>(undefined);

  readonly busy = this.saving.asReadonly();
  /** What went wrong and does not belong to a field. */
  readonly problem = this.refusal.asReadonly();

  constructor() {
    this.form.ngSubmit.pipe(takeUntilDestroyed()).subscribe(() => void this.submit());
  }

  private async submit(): Promise<void> {
    if (this.saving()) {
      return;
    }
    const { control: form } = this.form;
    // Errors from the server stay until a field changes. Their cause may be gone, so ask again.
    Object.values(form.controls).forEach((control) => {
      control.updateValueAndValidity();
    });
    this.refusal.set(undefined);
    if (form.invalid) {
      this.focusFirstMistake();
      return;
    }
    this.saving.set(true);
    try {
      await this.appSaveForm()();
    } catch (error) {
      this.explain(form, error);
    } finally {
      this.saving.set(false);
    }
  }

  private explain(form: FormGroup, error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) {
      this.errorHandler.handleError(error);
    }
    const problem = toProblem(error);
    const unplaced = problem.fieldErrors.filter((fieldError) => !place(fieldError, form));
    if (problem.fieldErrors.length === 0 || unplaced.length > 0) {
      this.refusal.set(problem);
    }
    if (form.invalid) {
      this.focusFirstMistake();
    }
  }

  private focusFirstMistake(): void {
    afterNextRender(
      () => {
        this.element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      },
      { injector: this.injector },
    );
  }
}

function place({ field, code }: FieldError, form: FormGroup): boolean {
  const control = (form.controls as Partial<Record<string, AbstractControl>>)[field];
  control?.setErrors({ [code]: true });
  return control !== undefined;
}
