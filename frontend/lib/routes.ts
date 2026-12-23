// Drawing prerequisites as routes on a grid of terms and lanes. Shared by the landing page and the map in My plan.
export type Route = [from: string, to: string];

/** Every course reachable from `code`, following the routes forward (what builds on it) or backward (what leads to it). */
export function follow(routes: Route[], code: string, back = false) {
  const seen = new Set<string>(), todo = [code];
  while (todo.length) { const at = todo.pop()!; for (const r of routes) { const [a, b] = back ? [r[1], r[0]] : r; if (a === at && !seen.has(b)) { seen.add(b); todo.push(b); } } }
  return seen;
}

/** A route between two stops on a grid of 100-unit cells. A long one leaves its lane and runs between the lanes, so it never passes behind another stop. */
export function track(a: [number, number], b: [number, number], nudge: number, turned: boolean) {
  const p = (x: number, y: number) => (turned ? `${y} ${x}` : `${x} ${y}`);
  const x1 = a[0] * 100 + 50, y1 = a[1] * 100 + 50, x2 = b[0] * 100 + 50, y2 = b[1] * 100 + 50;
  const bend = (x: number, from: number, to: number) => `L${p(x - 18, from)}C${p(x + 2, from)} ${p(x - 2, to)} ${p(x + 18, to)}`;
  if (b[0] - a[0] === 1) return `M${p(x1, y1)}${bend(x1 + 50, y1, y2)}L${p(x2, y2)}`;
  const between = (Math.floor((a[1] + b[1]) / 2 - (a[1] === b[1] && a[1] > 0 ? 1 : 0)) + 1) * 100 + nudge;
  return `M${p(x1, y1)}${bend(x1 + 50, y1, between)}${bend(x2 - 50, between, y2)}L${p(x2, y2)}`;
}

/** One route for every prerequisite that sits in an earlier term, leaving out a direct one when the same trip exists through a course between. */
export function planRoutes(terms: string[][], needs: Record<string, string[]>): Route[] {
  const term = new Map(terms.flatMap((cs, i) => cs.map((c) => [c, i] as const)));
  const before = new Map([...term].map(([c, t]) => [c, (needs[c] ?? []).filter((p) => (term.get(p) ?? t) < t)]));
  const all = [...before].flatMap(([c, ps]) => ps.map((p): Route => [p, c]));
  return all.filter(([p, c]) => !before.get(c)!.some((q) => q !== p && follow(all, q, true).has(p)));
}

/** A lane for every course on a route, so that routes run short and seldom cross. A seeded search: the same plan always gives the same map. */
export function routeLanes(terms: string[][], routes: Route[]): Map<string, number> {
  const on = new Set(routes.flat()), cols = terms.map((cs) => cs.filter((c) => on.has(c))), lanes = Math.max(1, ...cols.map((c) => c.length));
  const term = new Map(cols.flatMap((cs, i) => cs.map((c) => [c, i] as const)));
  // start each short column in the middle
  let grid = cols.map((cs) => { const pad = Math.floor((lanes - cs.length) / 2); return Array.from({ length: lanes }, (_, i) => cs[i - pad] ?? null); });
  const ends = routes.map(([a, b]) => [term.get(a)!, term.get(b)!]);
  const lanesOf = (g: (string | null)[][]) => new Map(g.flatMap((col) => col.flatMap((c, j) => (c ? [[c, j] as const] : []))));
  const cost = () => {
    const at = lanesOf(grid), ys = routes.map(([a, b]) => [at.get(a)!, at.get(b)!]);
    let sum = 0;
    ys.forEach(([y1, y2], i) => {
      sum += Math.abs(y1 - y2) ** 1.5 / (ends[i][1] - ends[i][0]) + .1 * (Math.abs(y1 - (lanes - 1) / 2) + Math.abs(y2 - (lanes - 1) / 2));
      for (let k = 0; k < i; k++) if (ends[i][0] < ends[k][1] && ends[k][0] < ends[i][1] && routes[i][0] !== routes[k][0] && routes[i][1] !== routes[k][1] && (y1 - ys[k][0]) * (y2 - ys[k][1]) < 0) sum += 1.2;
    });
    return sum;
  };
  let seed = 7, now = cost(), low = now, best = grid.map((c) => [...c]);
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const steps = lanes > 1 ? 4000 : 0;
  for (let i = 0; i < steps; i++) {
    const heat = 2.5 * (1 - i / steps) ** 2 + .01, col = grid[Math.floor(rand() * grid.length)], a = Math.floor(rand() * lanes), b = Math.floor(rand() * lanes);
    if (col[a] === col[b]) continue;
    [col[a], col[b]] = [col[b], col[a]];
    const next = cost();
    if (next <= now || rand() < Math.exp((now - next) / heat)) { now = next; if (now < low) { low = now; best = grid.map((c) => [...c]); } }
    else [col[a], col[b]] = [col[b], col[a]];
  }
  grid = best;
  return lanesOf(grid);
}
