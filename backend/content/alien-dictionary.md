---
slug: alien-dictionary
title: Alien Dictionary
pattern: Graphs
difficulty: Hard
lists: [nc75, nc150]
schema:
  fn: alienOrder
  params: [{name: words, type: 'List[str]'}]
  returns: str
  compare: checker
mistake_tags: [ignores-prefix-rule, all-positions-edges, no-cycle-check]
mistake_families: [wrong-model, wrong-model, graph-structure]
complexity: {time: 'O(total characters)', space: 'O(1) (at most 26 letters)'}
---

## summary
Words are sorted in an unknown alphabet. Return any ordering of their letters consistent with the list, or "" if none exists.

## constraints
- 1 ≤ words.length ≤ 100
- 1 ≤ words[i].length ≤ 100
- Lowercase English letters

## pattern
Topological sort over letter constraints.

## key_insight
Only the first differing letter of each adjacent pair tells you anything: it gives one edge a → b. Then topologically sort all letters; a cycle, or a word that comes before its own prefix, means no order exists.

## invariant
Every edge a → b comes from the first difference of an adjacent pair, and the output lists a before b. Executable: the output contains each letter once and satisfies every edge (or is "" exactly when no order exists).

## approach
1. Every letter in any word gets indegree 0.
2. For each adjacent pair: if w1 is longer and starts with w2, return "". Otherwise add an edge at the first differing position.
3. Kahn's algorithm; if not all letters are output, return "".

Time O(total characters).

## edge_cases
- One word (any order of its letters).
- ["abc", "ab"] (invalid).
- Letters that appear in no edge.

## related
- course-schedule
- verifying-an-alien-dictionary

## mistakes
- ignores-prefix-rule: missing that a longer word placed before its own prefix makes the order invalid.
- all-positions-edges: adding an ordering edge for every differing position instead of only the first.
- no-cycle-check: returning a partial order when the letters form a cycle, instead of "".

## hint_seeds
- L1: What exactly does one adjacent pair of sorted words tell you about the alphabet?
- L2: Write down every constraint from the smallest failing list. Can they all hold at once?
- L3: Check which positions create edges, what you do when one word is a prefix of the next, and how you detect a cycle.
- L4: Add one edge per adjacent pair at the first differing letter (return "" if a word precedes its prefix), topologically sort every letter, and return "" if a cycle stops the sort early.

```python reference
class Solution:
    def alienOrder(self, words: List[str]) -> str:
        after = {c: set() for w in words for c in w}
        indeg = {c: 0 for c in after}
        for w1, w2 in zip(words, words[1:]):
            for a, b in zip(w1, w2):
                if a != b:
                    if b not in after[a]:
                        after[a].add(b)
                        indeg[b] += 1
                    break
            else:
                if len(w1) > len(w2):
                    return ''
        queue = collections.deque(c for c in indeg if indeg[c] == 0)
        out = []
        while queue:
            c = queue.popleft()
            out.append(c)
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return ''.join(out) if len(out) == len(indeg) else ''
```

```python brute
class Solution:
    def alienOrder(self, words: List[str]) -> str:
        letters = sorted({c for w in words for c in w})
        for perm in itertools.permutations(letters):
            rank = {c: i for i, c in enumerate(perm)}
            keys = [[rank[c] for c in w] for w in words]
            if keys == sorted(keys):
                return ''.join(perm)
        return ''
```

```python generators
def gen_sorted(rng, n):
    alpha = rng.sample('abcd', rng.randint(1, 4))
    rank = {c: i for i, c in enumerate(alpha)}
    words = [''.join(rng.choice(alpha) for _ in range(rng.randint(1, 3))) for _ in range(rng.randint(1, 5))]
    return {'words': sorted(words, key=lambda w: [rank[c] for c in w])}

def gen_random(rng, n):
    return {'words': [''.join(rng.choice('abc') for _ in range(rng.randint(1, 3))) for _ in range(rng.randint(1, 5))]}

def valid(inp):
    w = inp['words']
    return 1 <= len(w) <= 100 and all(1 <= len(x) <= 100 and x.islower() and x.isalpha() for x in w)
```

```json examples
[
  {"input": {"words": ["wrt", "wrf", "er", "ett", "rftt"]}, "output": "wertf"},
  {"input": {"words": ["z", "x"]}, "output": "zx"},
  {"input": {"words": ["z", "x", "z"]}, "output": ""}
]
```
```python checker
import itertools

def check(inp, got):
    words = inp['words']
    letters = {c for w in words for c in w}
    def ok(order):
        rank = {c: i for i, c in enumerate(order)}
        keys = [[rank[c] for c in w] for w in words]
        return keys == sorted(keys)
    possible = any(ok(p) for p in itertools.permutations(sorted(letters)))
    if not possible:
        return got == ''
    return isinstance(got, str) and len(got) == len(letters) and set(got) == letters and ok(got)
```


```python bug
# ignores-prefix-rule
class Solution:
    def alienOrder(self, words: List[str]) -> str:
        after = {c: set() for w in words for c in w}
        indeg = {c: 0 for c in after}
        for w1, w2 in zip(words, words[1:]):
            for a, b in zip(w1, w2):
                if a != b:
                    if b not in after[a]:
                        after[a].add(b)
                        indeg[b] += 1
                    break
        queue = collections.deque(c for c in indeg if indeg[c] == 0)
        out = []
        while queue:
            c = queue.popleft()
            out.append(c)
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return ''.join(out) if len(out) == len(indeg) else ''
```

```python bug
# all-positions-edges
class Solution:
    def alienOrder(self, words: List[str]) -> str:
        after = {c: set() for w in words for c in w}
        indeg = {c: 0 for c in after}
        for w1, w2 in zip(words, words[1:]):
            if len(w1) > len(w2) and w1.startswith(w2):
                return ''
            for a, b in zip(w1, w2):
                if a != b and b not in after[a]:
                    after[a].add(b)
                    indeg[b] += 1
        queue = collections.deque(c for c in indeg if indeg[c] == 0)
        out = []
        while queue:
            c = queue.popleft()
            out.append(c)
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return ''.join(out) if len(out) == len(indeg) else ''
```

```python bug
# no-cycle-check
class Solution:
    def alienOrder(self, words: List[str]) -> str:
        after = {c: set() for w in words for c in w}
        indeg = {c: 0 for c in after}
        for w1, w2 in zip(words, words[1:]):
            if len(w1) > len(w2) and w1.startswith(w2):
                return ''
            for a, b in zip(w1, w2):
                if a != b:
                    if b not in after[a]:
                        after[a].add(b)
                        indeg[b] += 1
                    break
        queue = collections.deque(c for c in indeg if indeg[c] == 0)
        out = []
        while queue:
            c = queue.popleft()
            out.append(c)
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return ''.join(out)
```
