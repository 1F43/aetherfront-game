// Pin vertices to both lips of each scarp so narrow faces survive the terrain grid.

export const cliffContours = [-0.25, 0.09, 1.35, 1.6] as const;

export function splitCliffTriangles(
  triangles: number[],
  field: number[],
  addVertex: (a: number, b: number, t: number, contour: number) => number,
  contours: readonly number[] = cliffContours,
) {
  const output: number[] = [];
  const starts = new Uint32Array(triangles.length / 3 + 1);
  const count = field.length;
  const edges = contours.map(() => new Map<number, number>());

  function intersection(a: number, b: number, cut: number) {
    const low = Math.min(a, b),
      high = Math.max(a, b);
    const key = low * count + high;
    const cache = edges[cut];
    let id = cache.get(key);

    if (id === undefined) {
      const value = contours[cut];
      id = addVertex(low, high, (value - field[low]) / (field[high] - field[low]), value);
      cache.set(key, id);
    }

    return id;
  }

  for (let i = 0; i < triangles.length; i += 3) {
    starts[i / 3] = output.length;
    const a = triangles[i];
    const b = triangles[i + 1];
    const c = triangles[i + 2];
    const min = Math.min(field[a], field[b], field[c]);
    const max = Math.max(field[a], field[b], field[c]);

    if (!contours.some((cut) => cut > min && cut < max)) {
      output.push(a, b, c);
      continue;
    }
    const corners = [a, b, c];

    for (let band = 0; band <= contours.length; band++) {
      const lower = contours[band - 1] ?? -Infinity;
      const upper = contours[band] ?? Infinity;
      if (max <= lower || min >= upper) continue;
      const polygon: number[] = [];

      for (let j = 0; j < 3; j++) {
        const p = corners[j],
          q = corners[(j + 1) % 3];
        const start = field[p],
          end = field[q];
        if (start >= lower && start <= upper) polygon.push(p);
        if (start < lower && end > lower) polygon.push(intersection(p, q, band - 1));
        if (start < upper && end > upper) polygon.push(intersection(p, q, band));
        if (start > upper && end < upper) polygon.push(intersection(p, q, band));
        if (start > lower && end < lower) polygon.push(intersection(p, q, band - 1));
      }

      for (let j = 1; j + 1 < polygon.length; j++)
        output.push(polygon[0], polygon[j], polygon[j + 1]);
    }
  }

  starts[starts.length - 1] = output.length;
  return { indices: output, starts };
}
