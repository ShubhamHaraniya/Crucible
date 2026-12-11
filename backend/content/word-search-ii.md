---
slug: word-search-ii
title: Word Search II
pattern: Tries
difficulty: Hard
lists: [nc75, nc150]
schema:
  fn: findWords
  params: [{name: board, type: 'List[List[str]]'}, {name: words, type: 'List[str]'}]
  returns: 'List[str]'
  compare: unordered
mistake_tags: [reuses-cell, duplicate-results, single-start]
mistake_families: [reuse, duplicates, partial-check]
complexity: {time: 'O(cells · 4^L)', space: 'O(total word length)'}
---

## summary
Return every word from the list that can be spelled on the board by moving between horizontally or vertically adjacent cells, using each cell at most once per word.

## constraints
- 1 ≤ rows, cols ≤ 12
- 1 ≤ words.length ≤ 3·10^4
- 1 ≤ words[i].length ≤ 10
- Lowercase letters; words are unique

## pattern
Trie + backtracking DFS over the grid.

## key_insight
Put all words in a trie and walk the board once per starting cell, following the trie; this checks every word at the same time.

## invariant
Cells on the current path are marked, and the DFS only follows trie edges. Executable: the result equals the words for which a brute-force path search succeeds.

## approach
1. Build a trie of words.
2. DFS from every cell, following matching trie children and marking cells.
3. On reaching a word end, record it (once) and clear the flag.

Time O(cells · 4^L).

## edge_cases
- The same word reachable by two paths.
- A word that needs a cell twice.
- Words sharing prefixes.

## related
- word-search
- implement-trie-prefix-tree

## mistakes
- reuses-cell: letting a path step back onto a cell it already used.
- duplicate-results: reporting a word once for every path that spells it.
- single-start: starting the search only from the top-left cell.

## hint_seeds
- L1: Searching each word separately repeats work. What structure lets one walk check many words at once?
- L2: Trace the smallest failing board by hand for the word your code gets wrong.
- L3: Check where your search starts, whether cells can be reused, and whether a word can be reported twice.
- L4: Insert all words into a trie, DFS from every cell along trie edges with cells marked on the path, and record each word once when you reach its end.

```python reference
class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        root = {}
        for w in words:
            node = root
            for ch in w:
                node = node.setdefault(ch, {})
            node['$'] = w
        R, C, found = len(board), len(board[0]), []
        def dfs(r, c, node):
            ch = board[r][c]
            if ch not in node:
                return
            nxt = node[ch]
            if '$' in nxt:
                found.append(nxt.pop('$'))
            board[r][c] = '#'
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                rr, cc = r + dr, c + dc
                if 0 <= rr < R and 0 <= cc < C:
                    dfs(rr, cc, nxt)
            board[r][c] = ch
        for r in range(R):
            for c in range(C):
                dfs(r, c, root)
        return found
```

```python brute
def _exists(board, word):
    R, C = len(board), len(board[0])
    def dfs(r, c, i, seen):
        if i == len(word):
            return True
        if not (0 <= r < R and 0 <= c < C) or (r, c) in seen or board[r][c] != word[i]:
            return False
        seen.add((r, c))
        ok = any(dfs(r + dr, c + dc, i + 1, seen) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        seen.discard((r, c))
        return ok
    return any(dfs(r, c, 0, set()) for r in range(R) for c in range(C))


class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        return [w for w in set(words) if _exists(board, w)]
```

```python generators
def _board(rng, r, c, letters='ab'):
    return [[rng.choice(letters) for _ in range(c)] for _ in range(r)]

def gen_board(rng, n):
    r, c = rng.randint(1, 3), rng.randint(1, 3)
    words = list({''.join(rng.choice('ab') for _ in range(rng.randint(1, 4))) for _ in range(rng.randint(1, 5))})
    return {'board': _board(rng, r, c), 'words': words}

def valid(inp):
    b, w = inp['board'], inp['words']
    return 1 <= len(b) <= 12 and all(len(row) == len(b[0]) for row in b) and len(set(w)) == len(w) and all(w)
```

```json examples
[
  {"input": {"board": [["o", "a", "a", "n"], ["e", "t", "a", "e"], ["i", "h", "k", "r"], ["i", "f", "l", "v"]], "words": ["oath", "pea", "eat", "rain"]}, "output": ["eat", "oath"]},
  {"input": {"board": [["a", "b"], ["c", "d"]], "words": ["abcb"]}, "output": []}
]
```

```python bug
# reuses-cell
class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        R, C = len(board), len(board[0])
        def can(r, c, w, i):
            if i == len(w):
                return True
            if not (0 <= r < R and 0 <= c < C) or board[r][c] != w[i]:
                return False
            return any(can(r + dr, c + dc, w, i + 1) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        return [w for w in words if any(can(r, c, w, 0) for r in range(R) for c in range(C))]
```

```python bug
# duplicate-results
class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        R, C, found = len(board), len(board[0]), []
        def walk(r, c, w, i, seen):
            if i == len(w):
                found.append(w)
                return
            if not (0 <= r < R and 0 <= c < C) or (r, c) in seen or board[r][c] != w[i]:
                return
            seen.add((r, c))
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                walk(r + dr, c + dc, w, i + 1, seen)
            seen.discard((r, c))
        for w in words:
            for r in range(R):
                for c in range(C):
                    walk(r, c, w, 0, set())
        return found
```

```python bug
# single-start
class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        R, C = len(board), len(board[0])
        def can(r, c, w, i, seen):
            if i == len(w):
                return True
            if not (0 <= r < R and 0 <= c < C) or (r, c) in seen or board[r][c] != w[i]:
                return False
            seen.add((r, c))
            ok = any(can(r + dr, c + dc, w, i + 1, seen) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            seen.discard((r, c))
            return ok
        return [w for w in words if can(0, 0, w, 0, set())]
```
