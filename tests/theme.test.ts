import { describe, expect, it } from 'vitest';
import { choiceToSave } from '../src/ui/theme.ts';

describe('light and dark', () => {
  it('remembers a choice that differs from the device', () => {
    expect(choiceToSave('dark', 'light')).toBe('dark');
    expect(choiceToSave('light', 'dark')).toBe('light');
  });
  it('follows the device again once the choice matches it', () => {
    expect(choiceToSave('dark', 'dark')).toBeNull();
    expect(choiceToSave('light', 'light')).toBeNull();
  });
});
