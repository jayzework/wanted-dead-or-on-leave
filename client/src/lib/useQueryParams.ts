import { useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * URL search params for list pages (filters, pagination).
 *
 * `update(patch)` sets each key (an empty string removes it) and resets `page`
 * unless the patch sets it, replacing the history entry. It always applies the
 * patch to the latest params and is referentially stable, so it is safe to use
 * in effect dependency lists.
 */
export function useQueryParams() {
  const [params, setParams] = useSearchParams();
  const setParamsRef = useRef(setParams);
  setParamsRef.current = setParams;

  const update = useCallback((patch: Record<string, string>) => {
    setParamsRef.current(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  }, []);

  return { params, update };
}
