// Node only: what ran in an event loop gap, from a V8 CPU profile taken around the measured work, and answers that come
// in turns of their own, as tasks do in a browser.
import { Session } from 'node:inspector';

interface CallFrame {
  functionName: string;
  url: string;
  lineNumber: number;
}

interface ProfileNode {
  id: number;
  callFrame: CallFrame;
  children?: number[];
}

interface Profile {
  nodes: ProfileNode[];
  startTime: number;
  endTime: number;
  samples: number[];
  timeDeltas: number[];
}

interface Gap {
  from: number;
  to: number;
}

/**
 * Event loop gaps over `minMs`, probed every 2 ms, and a CPU profile sampled every 0.1 ms over the same time, so a gap
 * over the limit names the functions that ran in it.
 */
export async function startGapProfile(minMs: number) {
  const session = new Session();
  session.connect();
  const post = <T>(method: string, params?: object) =>
    new Promise<T>((resolve, reject) => {
      session.post(method, params ?? {}, (error, result) => (error ? reject(error) : resolve(result as T)));
    });
  await post('Profiler.enable');
  await post('Profiler.setSamplingInterval', { interval: 100 });
  await post('Profiler.start');
  // Profile times are microseconds on the monotonic clock `process.hrtime` reads; `performance.now` is ms from origin.
  const offsetUs = Number(process.hrtime.bigint()) / 1000 - performance.now() * 1000;

  const state = { measuring: false, longest: 0 };
  const gaps: Gap[] = [];
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    if (state.measuring) {
      state.longest = Math.max(state.longest, now - last);
      if (now - last > minMs) gaps.push({ from: last, to: now });
    }
    last = now;
  }, 2);

  /** Stops probing and profiling; `explain` then tells the top functions of each gap over `limitMs`. */
  const stop = async () => {
    clearInterval(timer);
    const { profile } = await post<{ profile: Profile }>('Profiler.stop');
    session.disconnect();
    return (limitMs: number, top = 12) =>
      gaps
        .filter((gap) => gap.to - gap.from >= limitMs)
        .map((gap) => explainGap(profile, gap, offsetUs, top))
        .join('\n');
  };
  return { state, gaps, stop };
}

/**
 * Answers after `ms`, each in a turn of Node's loop of its own, as a fetch's answer comes in a task of its own: Node runs
 * every due timer in one turn, where a browser runs each as a task, so due answers are handed over one per turn and a
 * probe between turns sees the tasks a browser would.
 */
export function answersInTasks() {
  const due: Array<() => void> = [];
  const handOver = () => {
    due.shift()?.();
    if (due.length > 0) setImmediate(handOver);
  };
  return <T>(value: () => Promise<T>, ms = 1) =>
    new Promise<T>((resolve, reject) =>
      setTimeout(() => {
        due.push(() => void value().then(resolve, reject));
        if (due.length === 1) setImmediate(handOver);
      }, ms),
    );
}

const frameName = ({ functionName, url, lineNumber }: CallFrame) =>
  `${functionName || '(anonymous)'} ${url.split('/').pop() ?? ''}:${lineNumber + 1}`;

function explainGap(profile: Profile, gap: Gap, offsetUs: number, top: number): string {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const parent = new Map<number, number>();
  for (const node of profile.nodes) for (const child of node.children ?? []) parent.set(child, node.id);
  const fromUs = gap.from * 1000 + offsetUs;
  const toUs = gap.to * 1000 + offsetUs;
  const self = new Map<string, number>();
  const inclusive = new Map<string, number>();
  let at = profile.startTime;
  let sampled = 0;
  for (let i = 0; i < profile.samples.length; i += 1) {
    at += profile.timeDeltas[i];
    if (at < fromUs || at > toUs) continue;
    // A sample stands for the time to the next one.
    const us = profile.timeDeltas[i + 1] ?? 100;
    sampled += us;
    let id: number | undefined = profile.samples[i];
    const leaf = byId.get(id);
    if (leaf !== undefined) self.set(frameName(leaf.callFrame), (self.get(frameName(leaf.callFrame)) ?? 0) + us);
    const seen = new Set<string>();
    while (id !== undefined) {
      const node = byId.get(id);
      if (node === undefined) break;
      const name = frameName(node.callFrame);
      if (!seen.has(name)) {
        seen.add(name);
        inclusive.set(name, (inclusive.get(name) ?? 0) + us);
      }
      id = parent.get(id);
    }
  }
  const list = (times: Map<string, number>) =>
    [...times]
      .filter(([name]) => !name.startsWith('(root)'))
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([name, us]) => `    ${(us / 1000).toFixed(1)} ms  ${name}`)
      .join('\n');
  return [
    `gap of ${(gap.to - gap.from).toFixed(1)} ms at ${gap.from.toFixed(0)} ms, ${(sampled / 1000).toFixed(1)} ms sampled`,
    '  self:',
    list(self),
    '  inclusive:',
    list(inclusive),
  ].join('\n');
}
