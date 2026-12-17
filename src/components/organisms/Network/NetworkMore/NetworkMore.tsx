import type { ReactNode } from 'react';

interface NetworkMoreProps {
  title: string;
  /** What the part shows, in a line under its title. */
  line?: string;
  children: ReactNode;
  'data-testid'?: string;
}

/** A part of a screen below its summary blocks, for whoever wants the whole of it: a small title, then the part. */
export function NetworkMore({ title, line, children, 'data-testid': testId }: NetworkMoreProps) {
  return (
    <section className="mt-6 flex w-full flex-col gap-3" data-testid={testId}>
      <div className="flex flex-col gap-1">
        <h4 className="text-xs leading-4 font-medium tracking-[1.2px] text-muted-foreground uppercase">{title}</h4>
        {line !== undefined && <p className="text-sm leading-5 text-secondary-foreground">{line}</p>}
      </div>
      {children}
    </section>
  );
}
