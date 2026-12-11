---
slug: pacific-atlantic-water-flow
title: Pacific Atlantic Water Flow
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: pacificAtlantic
  params: [{name: heights, type: 'List[List[int]]'}]
  returns: 'List[List[int]]'
  compare: unordered
mistake_tags: [strict-climb, wrong-border, one-ocean]
mistake_families: [wrong-comparison, state-update, wrong-model]
complexity: {time: 'O(rows · cols)', space: 'O(rows · cols)'}
---

## summary
Rain flows from a cell to a neighbour of equal or lower height. The Pacific touches the top and left edges, the Atlantic the bottom and right. Return every cell whose water can reach both oceans.

## constraints
- 1 ≤ rows, cols ≤ 200
- 0 ≤ heights[r][c] ≤ 10^5

## pattern
Multi-source graph search from the borders, in reverse.

## key_insight
Instead of asking where each cell's water goes, start at each ocean's border and climb to neighbours that are equal or higher. The cells reached from both oceans are the answer.

## invariant
A cell is in pac exactly when water from it can flow to the Pacific. Executable: the result matches a downhill search from every cell.

## approach
1. pac = cells reached by climbing (>=) from the top row and left column.
2. atl = same from the bottom row and right column.
3. Return pac ∩ atl.

Time O(rows · cols).

## edge_cases
- One cell (reaches both).
- Flat grid (every cell).
- One row or one column.

## related
- number-of-islands
- surrounded-regions

## mistakes
- strict-climb: climbing only to strictly higher cells, so flat plateaus are cut off.
- wrong-border: seeding the Pacific from the bottom row instead of the top row.
- one-ocean: returning cells that reach either ocean instead of both.

## hint_seeds
- L1: Searching downhill from every cell repeats work. What if you start at the oceans and walk uphill?
- L2: Mark by hand which cells of the smallest failing grid reach each ocean. Which mark does your code get wrong?
- L3: Check the climbing comparison, the border cells you start from, and how you combine the two oceans.
- L4: Flood uphill (to equal-or-higher neighbours) from the Pacific borders (top, left) and the Atlantic borders (bottom, right); return the cells in both.

```python reference
class Solution:
    def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:
        R, C = len(heights), len(heights[0])
        def climb(starts):
            seen, stack = set(starts), list(starts)
            while stack:
                i, j = stack.pop()
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if 0 <= a < R and 0 <= b < C and (a, b) not in seen and heights[a][b] >= heights[i][j]:
                        seen.add((a, b))
                        stack.append((a, b))
            return seen
        pac = climb([(0, c) for c in range(C)] + [(r, 0) for r in range(R)])
        atl = climb([(R - 1, c) for c in range(C)] + [(r, C - 1) for r in range(R)])
        return [[r, c] for r, c in pac & atl]
```

```python brute
class Solution:
    def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:
        R, C = len(heights), len(heights[0])
        out = []
        for r in range(R):
            for c in range(C):
                seen, stack, pac, atl = {(r, c)}, [(r, c)], False, False
                while stack:
                    i, j = stack.pop()
                    pac |= i == 0 or j == 0
                    atl |= i == R - 1 or j == C - 1
                    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        a, b = i + di, j + dj
                        if 0 <= a < R and 0 <= b < C and (a, b) not in seen and heights[a][b] <= heights[i][j]:
                            seen.add((a, b))
                            stack.append((a, b))
                if pac and atl:
                    out.append([r, c])
        return out
```

```python generators
def gen_grid(rng, n):
    R, C = rng.randint(1, 4), rng.randint(1, 4)
    return {'heights': [[rng.randint(0, 3) for _ in range(C)] for _ in range(R)]}

def valid(inp):
    h = inp['heights']
    return 1 <= len(h) <= 200 and all(len(row) == len(h[0]) >= 1 for row in h)
```

```json examples
[
  {"input": {"heights": [[1,2,2,3,5],[3,2,3,4,4],[2,4,5,3,1],[6,7,1,4,5],[5,1,1,2,4]]}, "output": [[0,4],[1,3],[1,4],[2,2],[3,0],[3,1],[4,0]]},
  {"input": {"heights": [[1]]}, "output": [[0,0]]}
]
```

```python bug
# strict-climb
class Solution:
    def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:
        R, C = len(heights), len(heights[0])
        def climb(starts):
            seen, stack = set(starts), list(starts)
            while stack:
                i, j = stack.pop()
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if 0 <= a < R and 0 <= b < C and (a, b) not in seen and heights[a][b] > heights[i][j]:
                        seen.add((a, b))
                        stack.append((a, b))
            return seen
        pac = climb([(0, c) for c in range(C)] + [(r, 0) for r in range(R)])
        atl = climb([(R - 1, c) for c in range(C)] + [(r, C - 1) for r in range(R)])
        return [[r, c] for r, c in pac & atl]
```

```python bug
# wrong-border
class Solution:
    def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:
        R, C = len(heights), len(heights[0])
        def climb(starts):
            seen, stack = set(starts), list(starts)
            while stack:
                i, j = stack.pop()
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if 0 <= a < R and 0 <= b < C and (a, b) not in seen and heights[a][b] >= heights[i][j]:
                        seen.add((a, b))
                        stack.append((a, b))
            return seen
        pac = climb([(R - 1, c) for c in range(C)] + [(r, 0) for r in range(R)])
        atl = climb([(R - 1, c) for c in range(C)] + [(r, C - 1) for r in range(R)])
        return [[r, c] for r, c in pac & atl]
```

```python bug
# one-ocean
class Solution:
    def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:
        R, C = len(heights), len(heights[0])
        def climb(starts):
            seen, stack = set(starts), list(starts)
            while stack:
                i, j = stack.pop()
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if 0 <= a < R and 0 <= b < C and (a, b) not in seen and heights[a][b] >= heights[i][j]:
                        seen.add((a, b))
                        stack.append((a, b))
            return seen
        pac = climb([(0, c) for c in range(C)] + [(r, 0) for r in range(R)])
        atl = climb([(R - 1, c) for c in range(C)] + [(r, C - 1) for r in range(R)])
        return [[r, c] for r, c in pac | atl]
```
