import { CopyPlus, FileUp, Lightbulb, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { fromCsv } from '../domain/csv';
import { newId } from '../domain/ids';
import { awardsNight, blank, podcast } from '../domain/samples';
import { readRundown } from '../domain/schema';
import { formatClock, formatDuration } from '../domain/time';
import { LIMITS, type Rundown } from '../domain/types';
import type { Library } from '../store/library';
import { go } from './hooks';
import { Item, Popover } from './Popover';
import { useToast } from './Toasts';

export function LibraryPage({ library, toggleLights }: { library: Library; toggleLights: () => void }) {
  const [list, setList] = useState(() => library.list());
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const say = useToast();
  const store = (doc: Rundown) => library.save({ rev: 1, savedAt: Date.now(), doc });
  const create = (doc: Rundown) => {
    if (store(doc)) go(`/r/${doc.id}`);
    else say('This browser refused to save. Free some space or allow site storage, then try again.', { tone: 'bad' });
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LIMITS.importBytes) { say('That file is over 2 MB, which is too big to be a rundown.', { tone: 'bad' }); return; }
    const text = await file.text();
    if (/\.json$/i.test(file.name)) {
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { raw = null; }
      const doc = readRundown(raw);
      if (doc) create({ ...doc, id: newId() });
      else say('That file isn’t a Standby backup.', { tone: 'bad' });
      return;
    }
    const result = fromCsv(text, file.name.replace(/\.[^.]+$/, '').slice(0, LIMITS.name));
    if ('error' in result) { say(result.error, { tone: 'bad' }); return; }
    if (result.warnings[0]) say(result.warnings.length > 1 ? `${result.warnings[0]} And ${result.warnings.length - 1} more.` : result.warnings[0], { tone: 'bad' });
    create(result.doc);
  };
  const remove = (id: string) => {
    const found = library.load(id);
    library.remove(id);
    setList(library.list());
    if (found.status === 'ok') say(`Deleted “${found.envelope.doc.name}”.`, { action: { label: 'Undo', run: () => { library.save(found.envelope); setList(library.list()); } } });
  };
  return (
    <main className="library" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); }}>
      <header>
        <img src="./icon.svg" alt="" width="36" height="36" /><h1>Standby</h1><span className="spacer" />
        <span className="badge">Clone Hackathon build</span>
        <button type="button" className="icon-button" aria-label="Switch the house lights" title="Switch the house lights" onClick={toggleLights}><Lightbulb size={18} /></button>
      </header>
      <section className="new">
        <button type="button" className="starter" onClick={() => create(blank())}><Plus size={20} /><b>Blank rundown</b><span>One empty cue</span></button>
        <button type="button" className="starter" onClick={() => create(awardsNight())}><span className="mini" aria-hidden><i /><i /><i /></span><b>Awards night</b><span>16 cues with a gap and an overlap to fix</span></button>
        <button type="button" className="starter" onClick={() => create(podcast())}><span className="mini two" aria-hidden><i /><i /><i /></span><b>Podcast recording</b><span>6 cues, host and guest</span></button>
        <button type="button" className="starter" onClick={() => picker.current?.click()}><FileUp size={20} /><b>Import a file</b><span>CSV or a Standby backup. You can drop it here too.</span></button>
        <input ref={picker} type="file" accept=".csv,.json,text/csv,application/json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      </section>
      <h2>Your rundowns</h2>
      {list.length === 0 ? <p className="muted">Nothing here yet. Start with a blank rundown, or open the awards night to look around.</p> : (
        <ul className="shelf">
          {list.map((r) => (
            <li key={r.id}>
              <a href={`#/r/${r.id}`}><b>{r.name}</b>{r.live && <span className="on-air">On air</span>}
                <span className="num">{new Date(`${r.date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, {formatClock(r.start).slice(0, 5)}</span>
                <span className="num">{r.cues} {r.cues === 1 ? 'cue' : 'cues'}</span><span className="num">{formatDuration(r.duration)}</span></a>
              <Popover label={`Options for ${r.name}`} trigger={(p) => <button type="button" className="icon-button" aria-label={`Options for ${r.name}`} {...p}><MoreHorizontal size={18} /></button>}>
                {(close) => (
                  <>
                    <Item icon={<CopyPlus size={15} />} onSelect={() => { close(); const f = library.load(r.id); if (f.status === 'ok') { store({ ...f.envelope.doc, id: newId(), name: `${r.name} (copy)`.slice(0, LIMITS.name) }); setList(library.list()); } }}>Make a copy</Item>
                    <Item danger icon={<Trash2 size={15} />} blocked={r.live ? 'This show is running.' : undefined} onSelect={() => { close(); remove(r.id); }}>Delete</Item>
                  </>
                )}
              </Popover>
            </li>
          ))}
        </ul>
      )}
      <footer>A clean-room study of a live show rundown, built for the haX.baby Clone Hackathon and modelled on the public behaviour of Rundown Studio. Not affiliated with it. Everything you type stays in this browser.</footer>
    </main>
  );
}
