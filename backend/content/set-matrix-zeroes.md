---
slug: set-matrix-zeroes
title: Set Matrix Zeroes
pattern: Math & Geometry
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: setZeroes
  params: [{name: matrix, type: 'List[List[int]]'}]
  returns: None
  compare: exact
  inplace: matrix
mistake_tags: [cascading-zeroes, rows-only, first-cell-flag]
mistake_families: [state-update, incomplete-work, state-update]
complexity: {time: 'O(m·n)', space: 'O(1) with first-row/column markers'}
---

## summary
If an element is 0, set its whole row and column to 0, in place.

## constraints
- 1 ≤ m, n ≤ 200
- -2^31 ≤ matrix[i][j] ≤ 2^31 - 1
- Change the matrix in place

## pattern
Record first, then write.

## key_insight
Decide which rows and columns to clear from the original zeros only; clearing while scanning would create zeros that were never there.

## invariant
rows and cols contain exactly the indices of original zeros. Executable: matches clearing from a copy of the original.

## approach
1. Collect rows and cols of every 0.
2. Set matrix[r][c] = 0 whenever r in rows or c in cols.

Time O(m·n); O(1) extra space is possible using the first row and column as markers plus two flags.

## edge_cases
- Zero in the first row or column.
- No zeros.
- Several zeros in one row.

## related
- rotate-image

## mistakes
- cascading-zeroes: zeroing rows and columns while still scanning, so new zeros spread further.
- rows-only: zeroing the row but not the column.
- first-cell-flag: using matrix[0][0] as the marker for both the first row and the first column.

## hint_seeds
- L1: Should the zeros you write count as new zeros? How do you avoid that?
- L2: Apply the rule by hand to the smallest failing matrix, starting from its original zeros only.
- L3: Check when you write zeros and which lines you clear.
- L4: First collect the rows and columns of the original zeros, then clear every cell in those rows or columns.

```python reference
class Solution:
    def setZeroes(self, matrix: List[List[int]]) -> None:
        rows = {r for r, row in enumerate(matrix) for x in row if x == 0}
        cols = {c for row in matrix for c, x in enumerate(row) if x == 0}
        for r, row in enumerate(matrix):
            for c in range(len(row)):
                if r in rows or c in cols:
                    row[c] = 0
```

```python brute
class Solution:
    def setZeroes(self, matrix: List[List[int]]) -> None:
        orig = [row[:] for row in matrix]
        for r, row in enumerate(orig):
            for c, x in enumerate(row):
                if x == 0:
                    for k in range(len(row)):
                        matrix[r][k] = 0
                    for k in range(len(orig)):
                        matrix[k][c] = 0
```

```python generators
def gen_matrix(rng, n):
    r, c = rng.randint(1, 4), rng.randint(1, 4)
    return {'matrix': [[0 if rng.random() < 0.2 else rng.randint(1, 9) for _ in range(c)] for _ in range(r)]}

def valid(inp):
    m = inp['matrix']
    return 1 <= len(m) <= 200 and all(len(r) == len(m[0]) >= 1 for r in m)
```

```json examples
[
  {"input": {"matrix": [[1, 1, 1], [1, 0, 1], [1, 1, 1]]}, "output": [[1, 0, 1], [0, 0, 0], [1, 0, 1]]},
  {"input": {"matrix": [[0, 1, 2, 0], [3, 4, 5, 2], [1, 3, 1, 5]]}, "output": [[0, 0, 0, 0], [0, 4, 5, 0], [0, 3, 1, 0]]}
]
```

```python bug
# cascading-zeroes
class Solution:
    def setZeroes(self, matrix: List[List[int]]) -> None:
        for r in range(len(matrix)):
            for c in range(len(matrix[0])):
                if matrix[r][c] == 0:
                    for k in range(len(matrix[0])):
                        matrix[r][k] = 0
                    for k in range(len(matrix)):
                        matrix[k][c] = 0
```

```python bug
# rows-only
class Solution:
    def setZeroes(self, matrix: List[List[int]]) -> None:
        rows = {r for r, row in enumerate(matrix) for x in row if x == 0}
        for r in rows:
            matrix[r][:] = [0] * len(matrix[r])
```

```python bug
# first-cell-flag
class Solution:
    def setZeroes(self, matrix: List[List[int]]) -> None:
        R, C = len(matrix), len(matrix[0])
        for r in range(R):
            for c in range(C):
                if matrix[r][c] == 0:
                    matrix[r][0] = 0
                    matrix[0][c] = 0
        for r in range(1, R):
            for c in range(1, C):
                if matrix[r][0] == 0 or matrix[0][c] == 0:
                    matrix[r][c] = 0
        if matrix[0][0] == 0:
            for c in range(C):
                matrix[0][c] = 0
            for r in range(R):
                matrix[r][0] = 0
```
