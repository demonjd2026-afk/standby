import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** The browser's own <dialog>: focus trap, Escape and inert background come built in. */
export function Dialog({ title, onClose, children, bare = false }: { title: string; onClose: () => void; children: ReactNode; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} className={bare ? 'dialog bare' : 'dialog'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {!bare && <header><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></header>}
      {children}
    </dialog>
  );
}
