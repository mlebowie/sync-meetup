import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

interface Props {
  withEvents: string[];
  withoutEvents: string[];
  value: string | null;
  onChange: (name: string | null) => void;
}

/** The partner picker on phones: one pill that opens a list, instead of a row of pills to scroll. */
const PartnerSelect = ({ withEvents, withoutEvents, value, onChange }: Props) => {
  const [open, setOpen] = useState(false);

  const option = (label: string, name: string | null) => (
    <button
      key={label}
      type="button"
      role="menuitemradio"
      aria-checked={value === name}
      onClick={() => {
        onChange(name);
        setOpen(false);
      }}
      className={cn(
        'flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm hover:bg-muted',
        value === name && 'font-semibold',
      )}
    >
      {label}
      {value === name && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
    </button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="menu"
          aria-label={`Partner: ${value ?? 'All partners'}`}
          className={cn(
            'inline-flex max-w-full items-center gap-2 min-h-11 rounded-full pl-4 pr-3.5 text-sm transition-colors',
            value ? 'bg-primary text-primary-foreground font-semibold' : 'bg-muted text-muted-foreground font-medium',
          )}
        >
          <span className="truncate">{value ?? 'All partners'}</span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-[min(300px,calc(100vw-16px))] p-1.5">
        <div
          role="menu"
          aria-label="Community partners"
          className="max-h-[min(60vh,var(--radix-popover-content-available-height))] overflow-y-auto"
        >
          {option('All partners', null)}
          {withEvents.map(name => option(name, name))}
          {withoutEvents.length > 0 && (
            <p className="mt-1.5 border-t border-border px-3 pb-1 pt-3 text-xs text-muted-foreground">
              Nothing coming up right now
            </p>
          )}
          {withoutEvents.map(name => option(name, name))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default PartnerSelect;
