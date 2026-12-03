export type NetworkDetail = [label: string, value: string];

/** Labelled values, label left and value right, in the same rhythm on every section of the page. */
export function NetworkDetails({
  rows,
  'data-testid': testId,
}: {
  rows: readonly NetworkDetail[];
  'data-testid'?: string;
}) {
  return (
    <dl className="grid w-full grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-3" data-testid={testId}>
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-sm font-medium text-secondary-foreground">{label}</dt>
          <dd className="text-right text-sm font-semibold break-words text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
