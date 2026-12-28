import '@fontsource-variable/archivo/wdth.css';
import { createRoot } from 'react-dom/client';
import { Library, type Store } from './store/library';
import './styles/tokens.css';
import './styles/base.css';
import './styles/editor.css';
import './styles/screens.css';
import { App, LIGHTS } from './ui/App';

/** Some browsers throw on the mere mention of localStorage. The app still runs, and says it can't save. */
const blocked: Store = { length: 0, key: () => null, getItem: () => null, setItem: () => { throw new Error('storage blocked'); }, removeItem: () => {} };
function storage(): Store {
  try { return window.localStorage; } catch { return blocked; }
}
const store = storage();
const prefs = { getItem: (k: string) => { try { return store.getItem(k); } catch { return null; } }, setItem: (k: string, v: string) => store.setItem(k, v) };

// Set the theme before the first paint, so a light-mode visitor never sees a dark flash.
if (prefs.getItem(LIGHTS) === 'up') document.documentElement.dataset.lights = 'up';

createRoot(document.getElementById('root')!).render(<App library={new Library(store)} prefs={prefs} />);
