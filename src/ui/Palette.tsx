import { Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Dialog } from './Dialog';

export interface Action { id: string; label: string; hint?: string; icon?: ReactNode; words?: string; run: () => void }

/** Every word typed has to appear somewhere; label matches at the start come first. */
export function search(actions: Action[], query: string): Action[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return actions.slice(0, 60);
  return actions
    .flatMap((a) => {
      const label = a.label.toLowerCase();
      const all = `${label} ${a.words?.toLowerCase() ?? ''}`;
      if (!words.every((w) => all.includes(w))) return [];
      return [{ a, score: label.startsWith(words[0]!) ? 0 : label.includes(words[0]!) ? 1 : 2 }];
    })
    .sort((x, y) => x.score - y.score).slice(0, 60).map((x) => x.a);
}

export function Palette({ actions, onClose }: { actions: Action[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const found = useMemo(() => search(actions, query), [actions, query]);
  const choose = (a: Action | undefined) => { if (a) { onClose(); a.run(); } };
  return (
    <Dialog title="Find a cue or command" onClose={onClose} bare>
      <div className="palette" onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(1, found.length);
          setAt(next);
          document.getElementById(`opt-${next}`)?.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') { e.preventDefault(); choose(found[at]); }
      }}>
        <label className="palette-input"><Search size={18} aria-hidden />
          <input autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={found[at] ? `opt-${at}` : undefined} aria-label="Find a cue or command"
            placeholder="Find a cue or command" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} /></label>
        <ul id="palette-list" role="listbox" aria-label="Results">
          {found.map((a, i) => (
            <li key={a.id} id={`opt-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => choose(a)}>
              <span className="item-icon">{a.icon}</span><span className="item-text">{a.label}</span>{a.hint && <span className="item-hint">{a.hint}</span>}
            </li>
          ))}
        </ul>
        {found.length === 0 && <p className="palette-none">Nothing matches “{query}”.</p>}
      </div>
    </Dialog>
  );
}
