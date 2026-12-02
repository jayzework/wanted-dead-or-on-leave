import { useId, useRef, type KeyboardEvent } from 'react';

/**
 * WAI-ARIA tabs pattern (automatic activation) for a horizontal tablist.
 * Returns prop getters for the tablist, each tab and each tab panel: ids and
 * aria-controls/aria-labelledby wiring, a roving tabindex (only the selected
 * tab is in the Tab order), and Left/Right/Home/End keyboard navigation that
 * moves focus and selects the new tab.
 */
export function useRovingTabs<K extends string>(keys: readonly K[], selected: K, onSelect: (key: K) => void) {
  const baseId = useId();
  const refs = useRef(new Map<K, HTMLButtonElement>());
  const tabId = (k: K) => `${baseId}-tab-${k}`;
  const panelId = (k: K) => `${baseId}-panel-${k}`;

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const i = keys.indexOf(selected);
    let next: number;
    switch (e.key) {
      case 'ArrowRight':
        next = (i + 1) % keys.length;
        break;
      case 'ArrowLeft':
        next = (i - 1 + keys.length) % keys.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = keys.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const k = keys[next];
    onSelect(k);
    refs.current.get(k)?.focus();
  };

  return {
    getTabListProps: (label: string) => ({ role: 'tablist' as const, 'aria-label': label, 'aria-orientation': 'horizontal' as const, onKeyDown }),
    getTabProps: (k: K) => ({
      ref: (el: HTMLButtonElement | null) => {
        if (el) refs.current.set(k, el);
        else refs.current.delete(k);
      },
      type: 'button' as const,
      role: 'tab' as const,
      id: tabId(k),
      'aria-selected': selected === k,
      'aria-controls': panelId(k),
      tabIndex: selected === k ? 0 : -1,
      onClick: () => onSelect(k),
    }),
    getTabPanelProps: (k: K) => ({ role: 'tabpanel' as const, id: panelId(k), 'aria-labelledby': tabId(k), tabIndex: 0 }),
  };
}
