'use client';

import { useSyncExternalStore } from 'react';
import { DiagramGallery } from '@/app/dev/diagrams/DiagramGallery';
import { VISUALISER_UNLOCK_KEY } from '@/lib/secretClicks';

const subscribe = () => () => {};

/** Hidden diagram visualiser. Not linked anywhere: it is unlocked by clicking the "Learning flow" label
 * on the landing page twelve times, and until then it looks like any missing page. */
export default function VisualiserPage() {
  // null on the server and during hydration, so the page renders nothing until the browser has read the flag.
  const unlocked = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(VISUALISER_UNLOCK_KEY) === '1',
    () => null,
  );

  if (unlocked === null) return null;

  if (!unlocked) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-2 bg-canvas text-content dark:text-white">
        <p className="text-sm font-semibold text-content-muted">404</p>
        <h1 className="text-2xl font-black">This page could not be found.</h1>
      </main>
    );
  }

  return <DiagramGallery />;
}
