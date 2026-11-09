import { useEffect, useState } from 'react';
import { Library } from './Library';
import { Reader } from './Reader';
import { useApplyTheme } from './useTheme';

function parseHash(): { view: 'library' } | { view: 'reader'; id: string } {
  const m = location.hash.match(/^#\/read\/(.+)$/);
  return m ? { view: 'reader', id: decodeURIComponent(m[1]) } : { view: 'library' };
}

export default function App() {
  useApplyTheme();
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route.view === 'reader' ? <Reader key={route.id} bookId={route.id} /> : <Library />;
}

export function openBook(id: string) {
  location.hash = `#/read/${encodeURIComponent(id)}`;
}
export function goLibrary() {
  location.hash = '#/';
}
