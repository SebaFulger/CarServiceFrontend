import { TestBed } from '@angular/core/testing';
import { setMedia } from '../../../testing/media';
import { Theme } from './theme';

describe('Theme', () => {
  const DARK = '(prefers-color-scheme: dark)';

  function start(): Theme {
    const theme = TestBed.inject(Theme);
    TestBed.tick();
    return theme;
  }

  function shown(): string | undefined {
    TestBed.tick();
    return document.documentElement.dataset['theme'];
  }

  it('follows the device until someone chooses', () => {
    const theme = start();
    expect(theme.choice()).toBe('system');
    expect(shown()).toBe('light');

    setMedia(DARK, true);

    expect(shown()).toBe('dark');
  });

  it('keeps a choice whatever the device does', () => {
    setMedia(DARK, true);
    const theme = start();

    theme.choose('light');

    expect(shown()).toBe('light');
    expect(localStorage.getItem('carservice.theme')).toBe('light');
  });

  it('returns to the device and forgets the choice', () => {
    localStorage.setItem('carservice.theme', 'dark');
    const theme = start();
    expect(shown()).toBe('dark');

    theme.choose('system');

    expect(shown()).toBe('light');
    expect(localStorage.getItem('carservice.theme')).toBeNull();
  });
});
