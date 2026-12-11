---
slug: rotate-image
title: Rotate Image
pattern: Math & Geometry
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: rotate
  params: [{name: matrix, type: 'List[List[int]]'}]
  returns: None
  compare: exact
  inplace: matrix
mistake_tags: [transpose-only, counter-clockwise, flip-only]
mistake_families: [incomplete-work, ordering, incomplete-work]
complexity: {time: 'O(n²)', space: 'O(1)'}
---

## summary
Rotate an n × n matrix 90° clockwise, in place.

## constraints
- n == matrix.length == matrix[i].length
- 1 ≤ n ≤ 20
- -1000 ≤ matrix[i][j] ≤ 1000
- Rotate in place

## pattern
Matrix transformation: transpose + reverse.

## key_insight
A clockwise rotation equals a transpose (swap across the main diagonal) followed by reversing each row.

## invariant
After the transpose, matrix[i][j] holds the old matrix[j][i]. Executable: the result equals [list(r) for r in zip(*old[::-1])].

## approach
1. For i < j: swap matrix[i][j] and matrix[j][i].
2. Reverse every row.

Time O(n²), space O(1).

## edge_cases
- 1 × 1.
- 2 × 2.
- Repeated values.

## related
- spiral-matrix
- set-matrix-zeroes

## mistakes
- transpose-only: transposing without reversing the rows.
- counter-clockwise: rotating counter-clockwise (reversing columns instead of rows).
- flip-only: only reversing each row.

## hint_seeds
- L1: Where does the top row end up after a clockwise turn? Can two simpler moves produce that?
- L2: Rotate the smallest failing matrix on paper and compare cell by cell.
- L3: Check which steps you do and in which direction you reverse.
- L4: Transpose in place (swap [i][j] with [j][i] for i < j), then reverse each row.

```python reference
class Solution:
    def rotate(self, matrix: List[List[int]]) -> None:
        n = len(matrix)
        for i in range(n):
            for j in range(i + 1, n):
                matrix[i][j], matrix[j][i] = matrix[j][i], matrix[i][j]
        for row in matrix:
            row.reverse()
```

```python brute
class Solution:
    def rotate(self, matrix: List[List[int]]) -> None:
        turned = [list(r) for r in zip(*matrix[::-1])]
        for i, row in enumerate(turned):
            matrix[i][:] = row
```

```python generators
def gen_matrix(rng, n):
    k = rng.randint(1, 4)
    return {'matrix': [[rng.randint(0, 9) for _ in range(k)] for _ in range(k)]}

def valid(inp):
    m = inp['matrix']
    return 1 <= len(m) <= 20 and all(len(r) == len(m) for r in m)
```

```json examples
[
  {"input": {"matrix": [[1, 2, 3], [4, 5, 6], [7, 8, 9]]}, "output": [[7, 4, 1], [8, 5, 2], [9, 6, 3]]},
  {"input": {"matrix": [[1]]}, "output": [[1]]}
]
```

```python bug
# transpose-only
class Solution:
    def rotate(self, matrix: List[List[int]]) -> None:
        n = len(matrix)
        for i in range(n):
            for j in range(i + 1, n):
                matrix[i][j], matrix[j][i] = matrix[j][i], matrix[i][j]
```

```python bug
# counter-clockwise
class Solution:
    def rotate(self, matrix: List[List[int]]) -> None:
        n = len(matrix)
        for i in range(n):
            for j in range(i + 1, n):
                matrix[i][j], matrix[j][i] = matrix[j][i], matrix[i][j]
        matrix.reverse()
```

```python bug
# flip-only
class Solution:
    def rotate(self, matrix: List[List[int]]) -> None:
        for row in matrix:
            row.reverse()
```
