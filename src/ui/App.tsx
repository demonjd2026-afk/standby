import { Component, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { awardsNight } from '../domain/samples';
import type { Library, LoadResult } from '../store/library';
import { Session, type Wire } from '../store/session';
import { Editor } from './Editor';
import { download, go, useRoute } from './hooks';
import { LibraryPage } from './LibraryPage';
import { Prompter, StageScreen } from './Outputs';
import { Toasts } from './Toasts';

export const LIGHTS = 'standby:v1:lights';

export function App({ library, prefs }: { library: Library; prefs: Pick<Storage, 'getItem' | 'setItem'> }) {
  const [page, id, view] = useRoute();
  const [lights, setLights] = useState(() => (prefs.getItem(LIGHTS) === 'up' ? 'up' : 'down'));
  useEffect(() => { document.documentElement.dataset.lights = lights; try { prefs.setItem(LIGHTS, lights); } catch { /* only a preference */ } }, [lights, prefs]);
  const toggle = useCallback(() => setLights((l) => (l === 'up' ? 'down' : 'up')), []);

  // A first visit opens a real show instead of an empty shelf.
  useEffect(() => {
    if (page) return;
    if (library.list().length > 0) { go('/library'); return; }
    const doc = awardsNight();
    go(library.save({ rev: 1, savedAt: Date.now(), doc }) ? `/r/${doc.id}` : '/library');
  }, [page, library]);

  return (
    <Guard>
      <Toasts>
        {page === 'r' && id ? <Rundown key={id} id={id} view={view} library={library} toggleLights={toggle} />
          : page ? <LibraryPage library={library} toggleLights={toggle} /> : null}
      </Toasts>
    </Guard>
  );
}

function Rundown({ id, view, library, toggleLights }: { id: string; view: string | undefined; library: Library; toggleLights: () => void }) {
  const [state, setState] = useState<Session | Exclude<LoadResult, { status: 'ok' }> | null>(null);
  useEffect(() => {
    const found = library.load(id);
    if (found.status !== 'ok') { setState(found); return; }
    const wire = 'BroadcastChannel' in window ? (new BroadcastChannel(`standby:${id}`) as unknown as Wire) : null;
    const session = new Session(library, found.envelope, found.show, wire);
    setState(session);
    const leaving = () => { if (document.visibilityState === 'hidden') session.flush(); };
    window.addEventListener('pagehide', session.flush);
    document.addEventListener('visibilitychange', leaving);
    return () => {
      window.removeEventListener('pagehide', session.flush);
      document.removeEventListener('visibilitychange', leaving);
      session.close();
    };
  }, [id, library]);

  if (state === null) return null;
  if (!(state instanceof Session)) {
    return (
      <main className="notice">
        <h1>{state.status === 'missing' ? 'This rundown isn’t on this device' : 'This rundown couldn’t be read'}</h1>
        <p>{state.status === 'missing' ? 'Rundowns are saved in the browser they were made in. To move one, save a backup file there and import it here.' : 'The saved data is damaged. We kept a copy, and you can download it.'}</p>
        {state.status === 'damaged' && <button type="button" className="button" onClick={() => download('damaged-rundown.txt', 'text/plain', state.raw)}>Download the damaged copy</button>}
        <a className="button primary" href="#/library">See all rundowns</a>
      </main>
    );
  }
  if (view === 'stage') return <StageScreen session={state} />;
  if (view === 'prompter') return <Prompter session={state} />;
  return <Editor session={state} toggleLights={toggleLights} />;
}

/** Last resort. The document is already saved, so reloading is safe, and says so. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="notice"><h1>Something in the page broke</h1><p>Your rundown is saved, and a running show keeps its time. Reload to carry on.</p>
        <button type="button" className="button primary" onClick={() => location.reload()}>Reload</button></main>
    );
  }
}
