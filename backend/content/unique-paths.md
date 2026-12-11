---
slug: unique-paths
title: Unique Paths
pattern: 2-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: uniquePaths
  params: [{name: m, type: int}, {name: n, type: int}]
  returns: int
  compare: exact
mistake_tags: [adds-diagonal, edges-zero, multiplies]
mistake_families: [wrong-model, initial-value, wrong-model]
complexity: {time: 'O(m·n)', space: 'O(n)'}
---

## summary
A robot starts at the top-left of an m × n grid and moves only right or down. Return how many paths reach the bottom-right.

## constraints
- 1 ≤ m, n ≤ 100
- The answer is at most 2·10^9

## pattern
2-D DP on a grid.

## key_insight
Each cell is entered from above or from the left, so paths(r, c) = paths(r − 1, c) + paths(r, c − 1), with 1 path along the first row and column.

## invariant
After processing row r, row[c] = paths to (r, c). Executable: equals C(m + n − 2, m − 1).

## approach
1. row = [1] * n.
2. For each of the remaining m − 1 rows: for c in 1..n − 1: row[c] += row[c − 1].
3. Return row[−1].

Time O(m·n), space O(n).

## edge_cases
- 1 × n or m × 1 (one path).
- Square grids.
- Large values (Python ints do not overflow).

## related
- climbing-stairs
- longest-common-subsequence

## mistakes
- adds-diagonal: also allowing diagonal moves.
- edges-zero: starting the first row and column at 0 instead of 1.
- multiplies: returning m · n instead of counting paths.

## hint_seeds
- L1: From which cells can the robot step into a given cell?
- L2: Fill in the path counts of the smallest failing grid by hand.
- L3: Check the moves you allow and the values on the first row and column.
- L4: Every first-row and first-column cell has 1 path; every other cell is the sum of the cell above and the cell to the left.

```python reference
class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        row = [1] * n
        for _ in range(m - 1):
            for c in range(1, n):
                row[c] += row[c - 1]
        return row[-1]
```

```python brute
class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        def paths(r, c):
            if r == m - 1 and c == n - 1:
                return 1
            if r >= m or c >= n:
                return 0
            return paths(r + 1, c) + paths(r, c + 1)
        return paths(0, 0)
```

```python generators
def gen_grid(rng, n):
    return {'m': rng.randint(1, 7), 'n': rng.randint(1, 7)}

def valid(inp):
    return 1 <= inp['m'] <= 100 and 1 <= inp['n'] <= 100
```

```json examples
[
  {"input": {"m": 3, "n": 7}, "output": 28},
  {"input": {"m": 3, "n": 2}, "output": 3}
]
```

```python bug
# adds-diagonal
class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        dp = [[1] * n for _ in range(m)]
        for r in range(1, m):
            for c in range(1, n):
                dp[r][c] = dp[r - 1][c] + dp[r][c - 1] + dp[r - 1][c - 1]
        return dp[-1][-1]
```

```python bug
# edges-zero
class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        dp = [[0] * n for _ in range(m)]
        dp[0][0] = 1
        for r in range(1, m):
            for c in range(1, n):
                dp[r][c] = dp[r - 1][c] + dp[r][c - 1]
        return dp[-1][-1]
```

```python bug
# multiplies
class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        return m * n
```
