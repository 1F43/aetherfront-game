// Test road and river costs without generating a map.

import assert from 'node:assert/strict';
import test from 'node:test';
import { cheapestRoute } from '../src/game/realmRoutes.ts';

function route(edges, start, goal) {
  return cheapestRoute(edges.length, start, goal, (cell, visit) => {
    for (const [next, cost] of edges[cell]) visit(next, cost);
  });
}

test('a longer road can cost less than a direct river crossing', () => {
  const edges = [
    [
      [3, 6],
      [1, 1],
    ],
    [[2, 0.65]],
    [[3, 1]],
    [],
  ];

  assert.deepEqual(route(edges, 0, 3), [0, 1, 2, 3]);
});

test('a cycle cannot create a route to an isolated settlement', () => {
  const edges = [[[1, 1]], [[0, 1]], []];
  assert.deepEqual(route(edges, 0, 2), []);
});

test('a route within a single cell contains just that cell', () => {
  assert.deepEqual(route([[]], 0, 0), [0]);
});
