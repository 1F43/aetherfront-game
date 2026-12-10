// Roads and rivers share a shortest path search with different travel costs.

type Visit = (next: number, cost: number) => void;
type Entry = { cell: number; cost: number };

function enqueue(queue: Entry[], entry: Entry) {
  let index = queue.length;
  queue.push(entry);

  while (index > 0) {
    const parent = (index - 1) >> 1;
    if (queue[parent].cost <= entry.cost) break;
    queue[index] = queue[parent];
    index = parent;
  }

  queue[index] = entry;
}

function takeCheapest(queue: Entry[]) {
  const cheapest = queue[0];
  const last = queue.pop()!;
  if (!queue.length) return cheapest;

  let index = 0;

  while (2 * index + 1 < queue.length) {
    let child = 2 * index + 1;
    const right = child + 1;
    if (right < queue.length && queue[right].cost < queue[child].cost) child = right;
    if (queue[child].cost >= last.cost) break;

    queue[index] = queue[child];
    index = child;
  }

  queue[index] = last;
  return cheapest;
}

export function cheapestRoute(
  size: number,
  start: number,
  goal: number,
  neighbors: (cell: number, visit: Visit) => void,
) {
  const costs = new Float64Array(size).fill(Infinity);
  const previous = new Int32Array(size).fill(-1);
  const queue: Entry[] = [{ cell: start, cost: 0 }];
  costs[start] = 0;

  while (queue.length) {
    const head = takeCheapest(queue);

    // A cheaper route may have reached this cell since we queued it.
    if (head.cost !== costs[head.cell]) continue;

    if (head.cell === goal) {
      const path = [];
      for (let cell = goal; cell !== -1; cell = previous[cell]) path.push(cell);
      return path.reverse();
    }

    neighbors(head.cell, (next, weight) => {
      const cost = head.cost + weight;
      if (cost >= costs[next]) return;

      costs[next] = cost;
      previous[next] = head.cell;
      enqueue(queue, { cell: next, cost });
    });
  }

  return [];
}
