import { ArrowDownToLine, CornerLeftUp, Plus, Timer, Wrench } from 'lucide-react';
import { planFixes, type Fix } from '../domain/fixes';
import type { Session } from '../store/session';
import { formatDuration } from '../domain/time';
import { Item, Popover } from './Popover';

/** The menu reads the session when it opens, so the proposed times are always current. */
export function FixMenu({ session, cueId, gap, onFix }: { session: Session; cueId: string; gap: number; onFix: (fix: Fix) => void }) {
  const word = gap > 0 ? 'gap' : 'overlap';
  return (
    <Popover label={`Fix the ${word}`} trigger={(p) => (
      <button type="button" className="gap-chip" data-kind={word} tabIndex={-1} {...p}>
        <span>{formatDuration(gap)} {word}</span><Wrench size={12} aria-hidden /><b>Fix</b>
      </button>
    )}>
      {(close) => {
        const { doc, schedule, show } = session.getSnapshot();
        const plan = planFixes(doc, schedule, cueId, show);
        if (!plan) return null;
        const item = (fix: Fix, icon: React.ReactNode) => (
          <Item key={fix.key} icon={icon} hint={fix.detail} blocked={fix.blocked} onSelect={() => { close(); onFix(fix); }}>{fix.label}</Item>
        );
        return (
          <>
            <p className="popover-title">{gap > 0 ? `${formatDuration(gap)} to spare above this cue` : `The cues above run ${formatDuration(gap)} too long`}</p>
            {item(plan.moveThis, <ArrowDownToLine size={15} />)}
            {item(plan.moveEarlier, <CornerLeftUp size={15} />)}
            {item(plan.insert, <Plus size={15} />)}
            <p className="popover-title rule">Or change one cue’s length</p>
            {plan.durations.map((f) => item(f, <Timer size={15} />))}
          </>
        );
      }}
    </Popover>
  );
}
