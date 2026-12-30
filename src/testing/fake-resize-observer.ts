const observers = new Set<FakeResizeObserver>();

/** jsdom has no layout, so nothing changes its size unless a test says so. */
export class FakeResizeObserver implements ResizeObserver {
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: ResizeObserverCallback) {
    observers.add(this);
  }

  /** Tells everyone who watches this element that it has another size. */
  static resize(target: Element, contentRect: Partial<DOMRectReadOnly> = {}): void {
    for (const observer of observers) {
      if (observer.targets.has(target)) {
        observer.callback([{ target, contentRect } as ResizeObserverEntry], observer);
      }
    }
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    observers.delete(this);
  }
}
