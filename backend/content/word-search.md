---
slug: word-search
title: Word Search
pattern: Backtracking
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: exist
  params: [{name: board, type: 'List[List[str]]'}, {name: word, type: str}]
  returns: bool
  compare: exact
mistake_tags: [reuses-cell, visited-not-restored, two-directions-only]
mistake_families: [reuse, state-update, partial-check]
complexity: {time: 'O(cells · 4^L)', space: 'O(L)'}
---

## summary
Return True if the word can be spelled by a path of horizontally or vertically adjacent cells, using each cell at most once.

## constraints
- 1 ≤ rows, cols ≤ 6
- 1 ≤ word.length ≤ 15
- Upper- and lowercase English letters

## pattern
Backtracking DFS on a grid.

## key_insight
Mark a cell while it is on the current path and unmark it when you back out, so other paths can still use it.

## invariant
The marked cells are exactly the current path. Executable: the answer matches an exhaustive path search.

## approach
1. For each cell, dfs(r, c, i).
2. Fail if out of bounds, marked, or board[r][c] != word[i].
3. Mark, try all 4 neighbours for i + 1, unmark.

Time O(cells · 4^L).

## edge_cases
- A word that needs to revisit a cell ("ABCB" on [[A, B], [C, D]]).
- One cell board.
- Paths that bend left or up.

## related
- word-search-ii
- number-of-islands

## mistakes
- reuses-cell: letting the path step back onto a cell it already used.
- visited-not-restored: leaving cells marked after a dead end, so later paths cannot use them.
- two-directions-only: moving only right and down.

## hint_seeds
- L1: A path may turn in any of four directions but may not reuse a cell. How do you remember which cells are in use?
- L2: Trace your search on the smallest failing board. Which cell does it use twice, or which path does it never try?
- L3: Check the directions you try and when you mark and unmark cells.
- L4: Depth-first from every cell: mark the cell, try all four neighbours for the next letter, then unmark it before returning.

```python reference
class Solution:
    def exist(self, board: List[List[str]], word: str) -> bool:
        R, C = len(board), len(board[0])
        def dfs(r, c, i):
            if i == len(word):
                return True
            if not (0 <= r < R and 0 <= c < C) or board[r][c] != word[i]:
                return False
            ch, board[r][c] = board[r][c], '#'
            ok = any(dfs(r + dr, c + dc, i + 1) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            board[r][c] = ch
            return ok
        return any(dfs(r, c, 0) for r in range(R) for c in range(C))
```

```python brute
class Solution:
    def exist(self, board: List[List[str]], word: str) -> bool:
        R, C = len(board), len(board[0])
        cells = [(r, c) for r in range(R) for c in range(C)]
        def paths(path):
            if len(path) == len(word):
                return True
            r, c = path[-1]
            for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if (nr, nc) in cells and (nr, nc) not in path and board[nr][nc] == word[len(path)]:
                    if paths(path + [(nr, nc)]):
                        return True
            return False
        return any(board[r][c] == word[0] and paths([(r, c)]) for r, c in cells)
```

```python generators
def gen_board(rng, n):
    r, c = rng.randint(1, 3), rng.randint(1, 3)
    board = [[rng.choice('ab') for _ in range(c)] for _ in range(r)]
    return {'board': board, 'word': ''.join(rng.choice('ab') for _ in range(rng.randint(1, 5)))}

def valid(inp):
    b, w = inp['board'], inp['word']
    return 1 <= len(b) <= 6 and all(len(row) == len(b[0]) for row in b) and 1 <= len(w) <= 15
```

```json examples
[
  {"input": {"board": [["A", "B", "C", "E"], ["S", "F", "C", "S"], ["A", "D", "E", "E"]], "word": "ABCCED"}, "output": true},
  {"input": {"board": [["A", "B", "C", "E"], ["S", "F", "C", "S"], ["A", "D", "E", "E"]], "word": "ABCB"}, "output": false}
]
```

```python bug
# reuses-cell
class Solution:
    def exist(self, board: List[List[str]], word: str) -> bool:
        R, C = len(board), len(board[0])
        def dfs(r, c, i):
            if i == len(word):
                return True
            if not (0 <= r < R and 0 <= c < C) or board[r][c] != word[i]:
                return False
            return any(dfs(r + dr, c + dc, i + 1) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        return any(dfs(r, c, 0) for r in range(R) for c in range(C))
```

```python bug
# visited-not-restored
class Solution:
    def exist(self, board: List[List[str]], word: str) -> bool:
        R, C = len(board), len(board[0])
        def dfs(r, c, i):
            if i == len(word):
                return True
            if not (0 <= r < R and 0 <= c < C) or board[r][c] != word[i]:
                return False
            board[r][c] = '#'
            return any(dfs(r + dr, c + dc, i + 1) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        return any(dfs(r, c, 0) for r in range(R) for c in range(C))
```

```python bug
# two-directions-only
class Solution:
    def exist(self, board: List[List[str]], word: str) -> bool:
        R, C = len(board), len(board[0])
        def dfs(r, c, i):
            if i == len(word):
                return True
            if not (0 <= r < R and 0 <= c < C) or board[r][c] != word[i]:
                return False
            ch, board[r][c] = board[r][c], '#'
            ok = dfs(r + 1, c, i + 1) or dfs(r, c + 1, i + 1)
            board[r][c] = ch
            return ok
        return any(dfs(r, c, 0) for r in range(R) for c in range(C))
```
