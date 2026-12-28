import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { Session } from '../store/session';

export const useSnapshot = (session: Session) => useSyncExternalStore(session.subscribe, session.getSnapshot);

/** Re-render on a steady beat. Wakes at once when the tab becomes visible again. */
export function useNow(everyMs: number, on = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const beat = () => setNow(Date.now());
    beat();
    if (!on) return;
    const timer = setInterval(beat, everyMs);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', beat); };
  }, [everyMs, on]);
  return now;
}

/** Keeps auto-start running while a page is open. */
export function useShowClock(session: Session) {
  useEffect(() => {
    const beat = () => session.tick();
    beat();
    const timer = setInterval(beat, 200);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', beat); };
  }, [session]);
}

/** Hash routes work on any static host, with no server rewrites. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (cb) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb); },
    () => window.location.hash,
  );
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}
export const go = (path: string) => { window.location.hash = path; };

/** A callback that never changes identity but always runs the latest version. */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => { ref.current = fn; });
  return useCallback((...args: A) => ref.current(...args), []);
}

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** When rows change order, slide each one from where it was (FLIP). */
export function useGlide(container: RefObject<HTMLElement | null>, order: string) {
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const before = tops.current;
    const after = new Map<string, number>();
    container.current?.querySelectorAll<HTMLElement>('[data-row]').forEach((el) => {
      const id = el.dataset.row!;
      after.set(id, el.offsetTop);
      const was = before.get(id);
      const shift = was === undefined ? 0 : was - el.offsetTop;
      if (calm() || before.size === 0) return;
      if (was === undefined) {
        el.animate([{ opacity: 0, transform: 'scaleY(.7)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
      } else if (shift !== 0 && Math.abs(shift) < 1600) {
        el.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    });
    tops.current = after;
  }, [container, order]);
}

/** Keep the screen on while a stage display is open. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try { lock = await navigator.wakeLock.request('screen'); if (gone) void lock.release(); } catch { /* battery saver said no */ }
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release(); };
  }, []);
}

export function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'rundown';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
