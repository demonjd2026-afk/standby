import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface Toast { id: number; text: string; tone: 'info' | 'bad'; action?: { label: string; run: () => void } }
type Say = (text: string, options?: { tone?: Toast['tone']; action?: Toast['action'] }) => void;
const Ctx = createContext<Say>(() => {});
export const useToast = () => useContext(Ctx);

export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const drop = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const say = useCallback<Say>((text, { tone = 'info', action } = {}) => {
    const id = next.current++;
    setList((l) => [...l.filter((t) => t.text !== text).slice(-2), { id, text, tone, ...(action ? { action } : {}) }]);
    setTimeout(() => drop(id), action ? 8000 : 5000);
  }, [drop]);
  return (
    <Ctx.Provider value={say}>
      {children}
      <div className="toasts" role="status">
        {list.map((t) => (
          <div key={t.id} className="toast" data-tone={t.tone}>
            <span>{t.text}</span>
            {t.action && <button type="button" className="link" onClick={() => { t.action!.run(); drop(t.id); }}>{t.action.label}</button>}
            <button type="button" className="icon-button small" aria-label="Dismiss" onClick={() => drop(t.id)}><X size={14} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
