/** What the index does about a setting just changed, under the control that changed it, until a sync after it ends. */
export function NetworkChange({ line }: { line: string }) {
  return (
    <p
      className="mt-3 text-sm leading-5 font-semibold text-foreground"
      role="status"
      data-testid="network-control-change"
    >
      {line}
    </p>
  );
}
