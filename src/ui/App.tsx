import { lazy, Suspense, useEffect, useState } from 'react';
import { Library } from './Library';
import { Reader } from './Reader';
import { useApplyTheme } from './useTheme';

// Paper Mode (KaTeX, code highlighting) loads only when a paper is opened.
const PaperReader = lazy(() => import('./paper/PaperReader'));

function parseHash(): { view: 'library' } | { view: 'reader' | 'paper'; id: string } {
  const m = location.hash.match(/^#\/(read|paper)\/(.+)$/);
  return m ? { view: m[1] === 'paper' ? 'paper' : 'reader', id: decodeURIComponent(m[2]) } : { view: 'library' };
}

export default function App() {
  useApplyTheme();
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (route.view === 'paper')
    return (
      <Suspense fallback={<div className="p-10 text-center text-[#fbf6ea]">Opening Paper Mode…</div>}>
        <PaperReader key={route.id} bookId={route.id} />
      </Suspense>
    );
  return route.view === 'reader' ? <Reader key={route.id} bookId={route.id} /> : <Library />;
}

export function openBook(id: string) {
  location.hash = `#/read/${encodeURIComponent(id)}`;
}
export function openPaper(id: string) {
  location.hash = `#/paper/${encodeURIComponent(id)}`;
}
export function goLibrary() {
  location.hash = '#/';
}
