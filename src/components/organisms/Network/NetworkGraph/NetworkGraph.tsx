'use client';

import { useId, useState } from 'react';
import { cn } from '@/libs/utils/utils';
import { chartMax, chartPaths } from '../network.activity';

/** The box the paths are drawn in; the SVG stretches it to its element. */
const WIDTH = 300;

interface NetworkGraphProps {
  /** One value per second, oldest first. */
  values: readonly number[];
  /** Lime while work a person waits on runs, muted otherwise. */
  working: boolean;
  /** `spark`: a bare line for the monitor; `full`: grid lines and the scale's top, as a task manager draws it. */
  variant: 'spark' | 'full';
  /** Changes once per second with the newest sample, which restarts the step to the left. */
  stepKey: number;
  className?: string;
  /** What the graph shows, for a screen reader. */
  label: string;
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * A filled line of activity per second, the newest at the right edge, on a scale fitted to the window with headroom
 * over its peak. Each new second slides the line one step to the left, so it scrolls the way a task manager's graph
 * does; with reduced motion it only redraws. The full graph keeps its scale in a column of its own, beside the plot,
 * so no line is drawn over a label.
 */
export function NetworkGraph({ values, working, variant, stepKey, className, label }: NetworkGraphProps) {
  const [still] = useState(reducedMotion);
  const clip = useId();
  const height = variant === 'spark' ? 40 : 100;
  const peak = values.reduce((high, value) => Math.max(high, value), 0);
  const max = chartMax(peak);
  const { line, area, step } = chartPaths(values, WIDTH, height, max);
  const plot = (
    <div className="relative min-w-0 flex-1">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 block size-full overflow-hidden"
      >
        <clipPath id={clip}>
          <rect width={WIDTH} height={height} />
        </clipPath>
        {variant === 'full' &&
          [0.25, 0.5, 0.75].map((share) => (
            <line
              key={share}
              x1={0}
              x2={WIDTH}
              y1={height * share}
              y2={height * share}
              vectorEffect="non-scaling-stroke"
              strokeDasharray="2 4"
              className="stroke-border"
            />
          ))}
        <g clipPath={`url(#${clip})`}>
          <g key={stepKey}>
            {!still && peak > 0 && (
              <animateTransform
                attributeName="transform"
                type="translate"
                from={`${step} 0`}
                to="0 0"
                dur="1s"
                fill="freeze"
              />
            )}
            <path d={area} className={working ? 'fill-brand/15' : 'fill-muted-foreground/12'} />
            <path
              d={line}
              fill="none"
              strokeWidth={variant === 'spark' ? 1.5 : 2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className={working ? 'stroke-brand' : 'stroke-muted-foreground'}
            />
          </g>
        </g>
      </svg>
    </div>
  );
  return (
    <div
      className={cn('flex gap-1.5', className)}
      data-testid={`network-graph-${variant}`}
      data-peak={peak}
      data-max={max}
    >
      {variant === 'full' && (
        <div
          aria-hidden="true"
          className="flex w-8 shrink-0 flex-col items-end justify-between text-[10px] leading-none font-medium text-muted-foreground tabular-nums"
        >
          <span>{`${max}/s`}</span>
          <span>{'0'}</span>
        </div>
      )}
      {plot}
    </div>
  );
}
