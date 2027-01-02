import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TextKey } from '../i18n/text-key';
import { Texts } from '../i18n/texts';

/** Names the browser tab after the page, in the active language. */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly texts = inject(Texts);
  private readonly key = signal<TextKey | undefined>(undefined);
  private readonly subject = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const { t } = this.texts;
      const key = this.key();
      const page = this.subject() ?? (key && t(key));
      const app = t('app.name');
      this.title.setTitle(page ? t('app.title', { page, app }) : app);
    });
  }

  /** Called by the router. The `title` of a route is a key from the language files. */
  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.subject.set(undefined);
    this.key.set(this.buildTitle(snapshot) as TextKey | undefined);
  }

  /** Replaces the general title once the page knows what it shows, for example which car. */
  showSubject(subject: string): void {
    this.subject.set(subject);
  }
}
