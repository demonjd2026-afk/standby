import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { formatClock, formatSegments, parseClock, parseDuration, spellDuration } from '../domain/time';

export type Leave = 'stay' | 'down' | 'right' | 'left';
interface EditorProps<T> { label: string; onCommit: (value: T, leave: Leave) => void; onCancel: () => void }

/** Enter, Tab and Escape behave the same in every editor. */
function useKeys(commit: (leave: Leave) => void, cancel: () => void) {
  const done = useRef(false);
  const once = (fn: () => void) => { if (!done.current) { done.current = true; fn(); } };
  return {
    onKeyDown: (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); once(cancel); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); once(() => commit('down')); }
      else if (e.key === 'Tab') { e.preventDefault(); once(() => commit(e.shiftKey ? 'left' : 'right')); }
    },
    onBlur: () => once(() => commit('stay')),
  };
}

export function TextEditor({ label, value, initial, max, onCommit, onCancel }: EditorProps<string> & { value: string; initial?: string | undefined; max: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(initial ?? value);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const keys = useKeys((leave) => onCommit(text, leave), onCancel);
  return <textarea ref={ref} className="cell-editor" rows={1} aria-label={label} value={text} maxLength={max} onChange={(e) => setText(e.target.value)} {...keys} />;
}

export function DurationEditor({ label, value, initial, onCommit, onCancel }: EditorProps<number> & { value: number; initial?: string | undefined }) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial ?? formatSegments(value));
  const parsed = parseDuration(text);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.focus({ preventScroll: true });
    if (initial === undefined) el.select();
    // Selecting the text is only right the first time the editor opens.
  }, []); // eslint-disable-line
  const keys = useKeys((leave) => (parsed === null ? onCancel() : onCommit(parsed, leave)), onCancel);
  const step = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && parsed !== null) {
      e.preventDefault(); e.stopPropagation();
      const el = e.currentTarget;
      const at = el.selectionEnd! - el.selectionStart! > 2 ? 3 : el.selectionStart!;
      const [size, from] = at < 3 ? [3600, 0] : at < 6 ? [60, 3] : [1, 6];
      const next = parsed + (e.key === 'ArrowUp' ? size : -size);
      if (next < 0 || next >= 86_400) return;
      setText(formatSegments(next));
      requestAnimationFrame(() => el.setSelectionRange(from, from + 2));
      return;
    }
    keys.onKeyDown(e);
  };
  return (
    <span className="time-editor">
      <input ref={ref} className="cell-editor num" aria-label={label} aria-invalid={parsed === null} value={text} maxLength={20} inputMode="text"
        onChange={(e) => setText(e.target.value)} onKeyDown={step} onBlur={keys.onBlur} />
      <span className="editor-hint" role="status">{parsed === null ? 'Try 90, 4m30s or 1:30:00' : spellDuration(parsed)}</span>
    </span>
  );
}

/** Commits seconds to pin the cue, or null to let it follow the one above. */
export function StartEditor({ label, value, initial, first, onCommit, onCancel }: EditorProps<number | null> & { value: number; initial?: string | undefined; first: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial ?? formatClock(value));
  const empty = text.trim() === '' && !first;
  const parsed = parseClock(text);
  useLayoutEffect(() => { ref.current!.focus({ preventScroll: true }); if (initial === undefined) ref.current!.select(); }, []); // eslint-disable-line
  // Opening the editor and leaving again must not pin a cue by accident.
  const untouched = initial === undefined && text === formatClock(value);
  const keys = useKeys((leave) => {
    if (untouched && leave === 'stay') onCancel();
    else if (empty) onCommit(null, leave);
    else if (parsed !== null) onCommit(parsed, leave);
    else onCancel();
  }, onCancel);
  return (
    <span className="time-editor">
      <input ref={ref} className="cell-editor num" aria-label={label} aria-invalid={parsed === null && !empty} value={text} maxLength={14} onChange={(e) => setText(e.target.value)} {...keys} />
      <span className="editor-hint" role="status">
        {empty ? 'Follows the cue above' : parsed === null ? 'Try 19:30 or 7:30pm' : first ? 'Show starts here' : `Pin to ${formatClock(parsed)}`}
      </span>
    </span>
  );
}
