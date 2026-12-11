type Node = { spanId: string; parentSpanId: string | null; startedAt: string; durationMs: number };
export function layoutTrace<T extends Node>(items: T[]) {
  const nodes = new Map(items.map((item) => [item.spanId, item]));
  const ordered = [...nodes.values()].sort(
    (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
  );
  const start = ordered.length ? Date.parse(ordered[0]?.startedAt ?? "") : 0;
  const total = Math.max(1, ...ordered.map((n) => Date.parse(n.startedAt) - start + n.durationMs));
  const children = new Map<string, T[]>();
  for (const node of ordered)
    if (node.parentSpanId)
      children.set(node.parentSpanId, [...(children.get(node.parentSpanId) ?? []), node]);
  const seen = new Set<string>();
  const rows: { node: T; depth: number; partial: boolean; left: number; width: number }[] = [];
  function visit(node: T, depth: number) {
    if (seen.has(node.spanId)) return;
    seen.add(node.spanId);
    rows.push({
      node,
      depth,
      partial: depth === 0 && node.parentSpanId !== null,
      left: (100 * (Date.parse(node.startedAt) - start)) / total,
      width: (100 * node.durationMs) / total,
    });
    for (const child of children.get(node.spanId) ?? []) visit(child, depth + 1);
  }
  for (const node of ordered)
    if (!node.parentSpanId || !nodes.has(node.parentSpanId)) visit(node, 0);
  for (const node of ordered) visit(node, 0);
  return rows;
}
