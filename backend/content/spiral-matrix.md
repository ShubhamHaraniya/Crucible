---
slug: spiral-matrix
title: Spiral Matrix
pattern: Math & Geometry
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: spiralOrder
  params: [{name: matrix, type: 'List[List[int]]'}]
  returns: 'List[int]'
  compare: exact
mistake_tags: [repeats-last-line, counter-clockwise, snake-rows]
mistake_families: [duplicates, ordering, wrong-model]
complexity: {time: 'O(m·n)', space: 'O(1) besides the output'}
---

## summary
Return all elements of an m × n matrix in clockwise spiral order, starting at the top-left.

## constraints
- 1 ≤ m, n ≤ 10
- -100 ≤ matrix[i][j] ≤ 100

## pattern
Simulation with shrinking boundaries.

## key_insight
Keep four walls (top, bottom, left, right). Walk one side, then move that wall inwards. Before the bottom and left walks, check the walls have not crossed.

## invariant
Every element outside the walls has been output exactly once. Executable: the output is a permutation of the matrix with the spiral order.

## approach
1. Walk top row left→right, top += 1.
2. Right column top→bottom, right −= 1.
3. If top <= bottom: bottom row right→left, bottom −= 1.
4. If left <= right: left column bottom→top, left += 1.

Time O(m·n).

## edge_cases
- One row or one column.
- Non-square matrices.
- 1 × 1.

## related
- rotate-image

## mistakes
- repeats-last-line: walking back along a single remaining row or column, so values repeat.
- counter-clockwise: going down the left side first (counter-clockwise).
- snake-rows: reading rows left-right then right-left instead of spiralling.

## hint_seeds
- L1: Think of the matrix as walls closing in. After walking a side, which wall moves?
- L2: Spiral the smallest failing matrix by hand. Where does your output repeat or turn the wrong way?
- L3: Check the order of the four sides and the checks before walking the bottom and left sides.
- L4: Walk top, right, bottom, left, shrinking that boundary after each, and skip the bottom/left walks when the boundaries have crossed.

```python reference
class Solution:
    def spiralOrder(self, matrix: List[List[int]]) -> List[int]:
        out = []
        top, bottom, left, right = 0, len(matrix) - 1, 0, len(matrix[0]) - 1
        while top <= bottom and left <= right:
            out += [matrix[top][c] for c in range(left, right + 1)]
            top += 1
            out += [matrix[r][right] for r in range(top, bottom + 1)]
            right -= 1
            if top <= bottom:
                out += [matrix[bottom][c] for c in range(right, left - 1, -1)]
                bottom -= 1
            if left <= right:
                out += [matrix[r][left] for r in range(bottom, top - 1, -1)]
                left += 1
        return out
```

```python brute
class Solution:
    def spiralOrder(self, matrix: List[List[int]]) -> List[int]:
        m = [row[:] for row in matrix]
        out = []
        while m:
            out += m.pop(0)
            m = [list(r) for r in zip(*m)][::-1]
        return out
```

```python generators
def gen_matrix(rng, n):
    r, c = rng.randint(1, 4), rng.randint(1, 4)
    return {'matrix': [[rng.randint(0, 9) for _ in range(c)] for _ in range(r)]}

def valid(inp):
    m = inp['matrix']
    return 1 <= len(m) <= 10 and all(len(r) == len(m[0]) >= 1 for r in m)
```

```json examples
[
  {"input": {"matrix": [[1, 2, 3], [4, 5, 6], [7, 8, 9]]}, "output": [1, 2, 3, 6, 9, 8, 7, 4, 5]},
  {"input": {"matrix": [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]]}, "output": [1, 2, 3, 4, 8, 12, 11, 10, 9, 5, 6, 7]}
]
```

```python bug
# repeats-last-line
class Solution:
    def spiralOrder(self, matrix: List[List[int]]) -> List[int]:
        out = []
        top, bottom, left, right = 0, len(matrix) - 1, 0, len(matrix[0]) - 1
        while top <= bottom and left <= right:
            out += [matrix[top][c] for c in range(left, right + 1)]
            top += 1
            out += [matrix[r][right] for r in range(top, bottom + 1)]
            right -= 1
            out += [matrix[bottom][c] for c in range(right, left - 1, -1)]
            bottom -= 1
            out += [matrix[r][left] for r in range(bottom, top - 1, -1)]
            left += 1
        return out
```

```python bug
# counter-clockwise
class Solution:
    def spiralOrder(self, matrix: List[List[int]]) -> List[int]:
        m = [list(r) for r in zip(*matrix)]
        out = []
        while m:
            out += m.pop(0)
            m = [list(r) for r in zip(*m)][::-1]
        return out
```

```python bug
# snake-rows
class Solution:
    def spiralOrder(self, matrix: List[List[int]]) -> List[int]:
        out = []
        for i, row in enumerate(matrix):
            out += row if i % 2 == 0 else row[::-1]
        return out
```
