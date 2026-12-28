import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface TriggerProps {
  ref: (el: HTMLElement | null) => void;
  onClick: () => void;
  'aria-haspopup': 'menu' | 'dialog';
  'aria-expanded': boolean;
}

interface Props {
  label: string;
  role?: 'menu' | 'dialog';
  trigger: (props: TriggerProps) => ReactNode;
  children: (close: () => void) => ReactNode;
}

/** Anchored panel: stays on screen, closes on Escape or an outside press, gives focus back. */
export function Popover({ label, role = 'menu', trigger, children }: Props) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); anchor.current?.focus({ preventScroll: true }); };

  useLayoutEffect(() => {
    const el = panel.current;
    const from = anchor.current?.getBoundingClientRect();
    if (!open || !el || !from) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const below = from.bottom + 6 + h <= window.innerHeight - 8;
    el.style.left = `${Math.max(8, Math.min(from.left, window.innerWidth - w - 8))}px`;
    el.style.top = `${Math.max(8, below ? from.bottom + 6 : from.top - h - 6)}px`;
    el.style.transformOrigin = below ? 'top left' : 'bottom left';
    el.querySelector<HTMLElement>('input, [role^="menuitem"]:not([aria-disabled="true"]), button')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) setOpen(false);
    };
    const shut = () => setOpen(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', shut);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', shut); };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); return; }
    if (role !== 'menu' || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
    items[(to + items.length) % items.length]?.focus();
  };

  return (
    <>
      {trigger({ ref: (el) => { anchor.current = el; }, onClick: () => setOpen((o) => !o), 'aria-haspopup': role, 'aria-expanded': open })}
      {open && createPortal(
        <div ref={panel} className="popover" role={role} aria-label={label} onKeyDown={onKeyDown}
          onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {children(close)}
        </div>, document.body)}
    </>
  );
}

interface ItemProps {
  children: ReactNode; icon?: ReactNode; hint?: ReactNode; danger?: boolean;
  checked?: boolean; blocked?: string | undefined; onSelect: () => void;
}
/** Blocked items stay focusable so the reason can be read, by eye or by screen reader. */
export function Item({ children, icon, hint, danger, checked, blocked, onSelect }: ItemProps) {
  return (
    <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={checked}
      aria-disabled={blocked ? true : undefined} className={danger ? 'item danger' : 'item'}
      onClick={() => { if (!blocked) onSelect(); }}>
      <span className="item-icon">{icon}</span>
      <span className="item-text">{children}{blocked && <small>{blocked}</small>}</span>
      {hint && <span className="item-hint">{hint}</span>}
      {checked !== undefined && <span className="switch" data-on={checked} />}
    </button>
  );
}
