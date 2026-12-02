import { useEffect } from 'react';

export const APP_TITLE = 'Wanted: Dead or On Leave';
const SEPARATOR = ' · ';

/** Sets `document.title` to "<page> · Wanted: Dead or On Leave" while the calling component is mounted. */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title}${SEPARATOR}${APP_TITLE}` : APP_TITLE;
  }, [title]);
}

/** The page part of the current document title (without the app name suffix). */
export function currentPageTitle() {
  const suffix = `${SEPARATOR}${APP_TITLE}`;
  return document.title.endsWith(suffix) ? document.title.slice(0, -suffix.length) : document.title;
}
