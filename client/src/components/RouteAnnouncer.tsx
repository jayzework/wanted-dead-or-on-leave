import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { currentPageTitle } from '../lib/useDocumentTitle';

/**
 * On client-side route changes (not the initial page load), moves focus to the
 * new page's h1 (or the <main id="main"> landmark when there is none) and
 * announces the page title through a visually hidden live region.
 */
export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [message, setMessage] = useState('');
  // Compare against the previous pathname (rather than a "first render" flag) so
  // StrictMode's double-invoked mount effect doesn't count as a navigation.
  const previous = useRef(pathname);

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    // Give the new page a moment to render (and set its document title) first.
    const t = window.setTimeout(() => {
      const main = document.getElementById('main');
      const target = main?.querySelector<HTMLElement>('h1') ?? main;
      // Respect a page that already placed focus inside its content (e.g. the login form's autofocus).
      const alreadyFocusedInPage = !!main && main !== document.activeElement && main.contains(document.activeElement);
      if (target && !alreadyFocusedInPage) {
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus();
      }
      setMessage(`Navigated to ${currentPageTitle()}`);
    }, 100);
    return () => window.clearTimeout(t);
  }, [pathname]);

  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  );
}
