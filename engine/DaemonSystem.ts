export interface DaemonDescriptor {
  id: number;
  name: string;
  intervalMs: number;
  lastRunMs: number;
  accumulatedMs: number;
  runCount: number;
  avgCostMs: number;
  enabled: boolean;
  task: (dtMs: number, nowMs: number) => void;
}

/**
 * Coordinates 10 lightweight subsystem daemons on staggered cadence budgets
 * so sprite liquification, AI, repair scans, logistics, and GC stay lock-stepped at 60 FPS.
 */
export class DaemonSystem {
  private daemons: Map<string, DaemonDescriptor> = new Map();
  private orderedIds: string[] = [];
  private frameBudgetMs = 4.5;

  register(name: string, intervalMs: number, task: (dtMs: number, nowMs: number) => void) {
    if (this.daemons.has(name)) {
      const existing = this.daemons.get(name)!;
      existing.intervalMs = intervalMs;
      existing.task = task;
      return;
    }
    const id = this.orderedIds.length + 1;
    this.orderedIds.push(name);
    this.daemons.set(name, {
      id,
      name,
      intervalMs,
      lastRunMs: 0,
      accumulatedMs: 0,
      runCount: 0,
      avgCostMs: 0,
      enabled: true,
      task,
    });
  }

  resetTimers() {
    for (const d of this.daemons.values()) {
      d.lastRunMs = 0;
      d.accumulatedMs = 0;
    }
  }

  tick(dtMs: number, nowMs: number) {
    const frameStart = performance.now();
    for (const name of this.orderedIds) {
      const d = this.daemons.get(name);
      if (!d || !d.enabled) continue;
      d.accumulatedMs += dtMs;
      if (d.accumulatedMs < d.intervalMs) continue;

      // Respect frame budget for non-critical intervals > 0
      if (d.intervalMs >= 250 && performance.now() - frameStart > this.frameBudgetMs) {
        continue;
      }

      const elapsed = d.accumulatedMs;
      d.accumulatedMs = 0;
      const t0 = performance.now();
      d.task(elapsed, nowMs);
      const cost = performance.now() - t0;
      d.avgCostMs = d.runCount === 0 ? cost : d.avgCostMs * 0.85 + cost * 0.15;
      d.lastRunMs = nowMs;
      d.runCount++;
    }
  }

  getCount(): number {
    return this.daemons.size;
  }

  getDescriptors(): DaemonDescriptor[] {
    return this.orderedIds
      .map((name) => this.daemons.get(name)!)
      .filter(Boolean);
  }
}
