import { useEffect, useRef, type RefObject } from 'react';

/**
 * Shared modal-dialog behaviour for elements with role="dialog" aria-modal="true":
 *  - moves focus into the dialog on open (`[data-autofocus]` first, then the first form field,
 *    then the first tabbable element, then the dialog itself),
 *  - traps Tab / Shift+Tab inside the dialog,
 *  - makes everything outside the dialog's parent `inert` (the parent is expected to be the overlay
 *    wrapper holding the dialog and its click-to-close backdrop; live regions such as toasts are left alone),
 *  - closes on Escape,
 *  - restores focus to the previously focused element (or `returnFocus`) on close.
 *
 * Dialogs can be stacked (e.g. a confirm opened from the mobile drawer); only the top-most
 * dialog reacts to keyboard events.
 */

const TABBABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[tabindex]',
].join(',');

const FIELDS = 'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])';

function isVisible(el: HTMLElement) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

export function getTabbable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.closest('[inert]') && isVisible(el),
  );
}

/** Set `inert` on everything in <body> except `keep` subtrees and ancestors of them. Returns an undo function. */
function inertOutside(keep: Element[]): () => void {
  const changed: Element[] = [];
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (keep.includes(child)) continue;
      if (keep.some((k) => child.contains(k))) {
        walk(child);
      } else if (!child.hasAttribute('inert') && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(child.tagName)) {
        child.setAttribute('inert', '');
        changed.push(child);
      }
    }
  };
  walk(document.body);
  return () => changed.forEach((el) => el.removeAttribute('inert'));
}

const stack: RefObject<HTMLElement | null>[] = [];

interface Options {
  open: boolean;
  onClose: () => void;
  /** Element to focus when the dialog closes. Defaults to whatever was focused when it opened. */
  returnFocus?: RefObject<HTMLElement | null>;
}

export function useDialog(ref: RefObject<HTMLElement | null>, { open, onClose, returnFocus }: Options) {
  // Keep the latest callbacks without re-running the effect (callers often pass inline functions).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const returnRef = useRef(returnFocus);
  returnRef.current = returnFocus;

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;

    const previous = document.activeElement as HTMLElement | null;
    stack.push(ref);

    const liveRegions = Array.from(document.querySelectorAll('[aria-live], [role="alert"], [role="status"]')).filter(
      (el) => !el.contains(dialog),
    );
    const overlay = dialog.parentElement && dialog.parentElement !== document.body ? dialog.parentElement : dialog;
    const undoInert = inertOutside([overlay, ...liveRegions]);

    const initial =
      dialog.querySelector<HTMLElement>('[data-autofocus]') ??
      dialog.querySelector<HTMLElement>(FIELDS) ??
      getTabbable(dialog)[0] ??
      dialog;
    if (initial === dialog && dialog.tabIndex < 0 && !dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
    initial.focus();

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== ref) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = getTabbable(dialog);
      if (items.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      if (e.shiftKey && (active === first || active === dialog || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.lastIndexOf(ref);
      if (i >= 0) stack.splice(i, 1);
      undoInert();
      const target = returnRef.current?.current ?? previous;
      if (target?.isConnected) target.focus();
    };
  }, [open, ref]);
}
