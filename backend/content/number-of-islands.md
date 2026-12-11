---
slug: number-of-islands
title: Number of Islands
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: numIslands
  params: [{name: grid, type: 'List[List[str]]'}]
  returns: int
  compare: exact
mistake_tags: [counts-cells, two-directions, diagonal-links]
mistake_families: [wrong-model, partial-check, graph-structure]
complexity: {time: 'O(rows · cols)', space: 'O(rows · cols)'}
---

## summary
Given a grid of "1" (land) and "0" (water), count the islands: groups of land connected horizontally or vertically.

## constraints
- 1 ≤ rows, cols ≤ 300
- grid[i][j] is "0" or "1"

## pattern
Graph traversal (flood fill) on a grid.

## key_insight
Every time you find unvisited land, that is a new island; flood it all so none of its cells are counted again.

## invariant
After flooding from a cell, every land cell 4-connected to it is marked. Executable: the count equals the number of union-find components of land cells.

## approach
1. For each cell that is "1": count += 1, then DFS/BFS marking every 4-connected "1" as visited.

Time O(rows · cols).

## edge_cases
- All water.
- One big snake-shaped island.
- Islands touching only at a corner (separate).

## related
- max-area-of-island
- pacific-atlantic-water-flow

## mistakes
- counts-cells: counting land cells instead of connected groups.
- two-directions: flooding only right and down, so U-shaped islands split in two.
- diagonal-links: treating diagonal neighbours as connected.

## hint_seeds
- L1: Each island should be counted once. What do you do with its other cells after counting it?
- L2: Colour the smallest failing grid by hand into islands. Which cells does your flood fill miss or join?
- L3: Check which neighbours you visit and what you count.
- L4: Scan cells; on unvisited land, add one and flood fill in all four directions, marking cells so they are not counted again.

```python reference
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        R, C = len(grid), len(grid[0])
        seen, count = set(), 0
        for r in range(R):
            for c in range(C):
                if grid[r][c] == '1' and (r, c) not in seen:
                    count += 1
                    stack = [(r, c)]
                    seen.add((r, c))
                    while stack:
                        i, j = stack.pop()
                        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            a, b = i + di, j + dj
                            if 0 <= a < R and 0 <= b < C and grid[a][b] == '1' and (a, b) not in seen:
                                seen.add((a, b))
                                stack.append((a, b))
        return count
```

```python brute
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        R, C = len(grid), len(grid[0])
        parent = {(r, c): (r, c) for r in range(R) for c in range(C) if grid[r][c] == '1'}
        def find(x):
            while parent[x] != x:
                x = parent[x]
            return x
        for (r, c) in list(parent):
            for nb in ((r + 1, c), (r, c + 1)):
                if nb in parent:
                    parent[find(nb)] = find((r, c))
        return len({find(x) for x in parent})
```

```python generators
def gen_grid(rng, n):
    R, C = rng.randint(1, 4), rng.randint(1, 4)
    p = rng.random()
    return {'grid': [['1' if rng.random() < p else '0' for _ in range(C)] for _ in range(R)]}

def valid(inp):
    g = inp['grid']
    return 1 <= len(g) <= 300 and all(len(row) == len(g[0]) >= 1 for row in g) and all(x in '01' for row in g for x in row)
```

```json examples
[
  {"input": {"grid": [["1","1","1","1","0"],["1","1","0","1","0"],["1","1","0","0","0"],["0","0","0","0","0"]]}, "output": 1},
  {"input": {"grid": [["1","1","0","0","0"],["1","1","0","0","0"],["0","0","1","0","0"],["0","0","0","1","1"]]}, "output": 3}
]
```

```python bug
# counts-cells
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        return sum(x == '1' for row in grid for x in row)
```

```python bug
# two-directions
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        R, C = len(grid), len(grid[0])
        seen, count = set(), 0
        def flood(i, j):
            if not (0 <= i < R and 0 <= j < C) or grid[i][j] != '1' or (i, j) in seen:
                return
            seen.add((i, j))
            flood(i + 1, j)
            flood(i, j + 1)
        for r in range(R):
            for c in range(C):
                if grid[r][c] == '1' and (r, c) not in seen:
                    count += 1
                    flood(r, c)
        return count
```

```python bug
# diagonal-links
class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        R, C = len(grid), len(grid[0])
        seen, count = set(), 0
        def flood(i, j):
            if not (0 <= i < R and 0 <= j < C) or grid[i][j] != '1' or (i, j) in seen:
                return
            seen.add((i, j))
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    flood(i + di, j + dj)
        for r in range(R):
            for c in range(C):
                if grid[r][c] == '1' and (r, c) not in seen:
                    count += 1
                    flood(r, c)
        return count
```
