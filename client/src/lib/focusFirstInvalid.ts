/**
 * After a failed submit, move focus to the first control flagged `aria-invalid="true"` so keyboard and
 * screen-reader users land on the problem (and it is scrolled into view on long forms).
 * Errors are set via React state, so wait a frame for the attributes to render.
 */
export function focusFirstInvalid(form: HTMLFormElement | null) {
  if (!form) return;
  requestAnimationFrame(() => {
    const el = form.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
  });
}
