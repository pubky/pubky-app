export interface NetworkFigure {
  /** Names the figure for tests. */
  id: string;
  label: string;
  value: string;
  detail: string;
}

/** The headline numbers, two per row on a phone, four from md up, in hairline cells. */
export function NetworkFigures({ figures }: { figures: readonly NetworkFigure[] }) {
  return (
    <dl
      className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-4"
      data-testid="network-figures"
    >
      {figures.map(({ id, label, value, detail }) => (
        <div key={id} className="flex min-w-0 flex-col gap-2 bg-card p-4 md:p-5">
          <dt className="text-xs font-medium tracking-[1.2px] text-muted-foreground uppercase">{label}</dt>
          <dd
            className="text-3xl leading-none font-bold text-foreground tabular-nums"
            data-testid={`network-figure-${id}`}
          >
            {value}
          </dd>
          <dd className="truncate text-xs font-medium text-muted-foreground">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}
