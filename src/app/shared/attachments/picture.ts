import { Directive, effect, ElementRef, inject, input } from '@angular/core';

/** Shows a picture that is only in memory. The policy of the page allows no address for one. */
@Directive({ selector: 'canvas[appPicture]' })
export class Picture {
  readonly appPicture = input.required<ImageBitmap>();

  constructor() {
    const canvas = inject<ElementRef<HTMLCanvasElement>>(ElementRef).nativeElement;
    effect(() => {
      const picture = this.appPicture();
      canvas.width = picture.width;
      canvas.height = picture.height;
      canvas.getContext('2d')?.drawImage(picture, 0, 0);
    });
  }
}
