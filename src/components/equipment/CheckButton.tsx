import { Check } from 'lucide-react';
import { cn } from '../../lib/cn.ts';

/** Casilla circular para marcar "lo tengo". */
export function CheckButton({
  checked,
  onToggle,
  label,
  size = 22,
  disabled,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  size?: number;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={checked ? 'Lo tengo · clic para marcar que te falta' : 'Marcar como conseguido'}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'group/check relative flex shrink-0 items-center justify-center rounded-full transition-[background-color,border-color,transform] duration-200 active:scale-90 disabled:opacity-50',
        checked
          ? 'animate-check bg-accent text-accent-ink shadow-[0_0_0_3px_var(--accent-soft)]'
          : 'border-[1.5px] border-line-strong bg-surface hover:border-accent hover:bg-accent-soft',
      )}
      style={{ width: size, height: size }}
    >
      <Check
        size={Math.round(size * 0.58)}
        strokeWidth={3}
        className={cn('transition-opacity', checked ? 'opacity-100' : 'text-accent opacity-0 group-hover/check:opacity-60')}
      />
    </button>
  );
}
