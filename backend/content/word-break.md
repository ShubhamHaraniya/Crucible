---
slug: word-break
title: Word Break
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: wordBreak
  params: [{name: s, type: str}, {name: wordDict, type: 'List[str]'}]
  returns: bool
  compare: exact
mistake_tags: [greedy-longest, greedy-shortest, covers-not-splits]
mistake_families: [greedy-choice, greedy-choice, wrong-model]
complexity: {time: 'O(n · total word length)', space: 'O(n)'}
---

## summary
Return True if s can be split into a sequence of one or more dictionary words (words may repeat).

## constraints
- 1 ≤ s.length ≤ 300
- 1 ≤ wordDict.length ≤ 1000
- 1 ≤ wordDict[i].length ≤ 20
- Lowercase letters; words are unique

## pattern
1-D DP over prefixes.

## key_insight
ok[i] is True if s[:i] can be split. ok[i] holds when some word w ends at i and ok[i − len(w)] holds.

## invariant
ok[i] is True exactly when s[:i] splits into dictionary words. Executable: matches trying every split.

## approach
1. ok = [True] + [False] * len(s).
2. For i in 1..n: ok[i] = any(ok[i − len(w)] and s[i − len(w):i] == w for w in words).
3. Return ok[n].

Time O(n · total word length).

## edge_cases
- A greedy choice that leads to a dead end ("abc" with ["ab", "a", "bc"]).
- Words that overlap but do not tile.
- Repeated use of one word.

## related
- coin-change
- word-break-ii

## mistakes
- greedy-longest: always taking the longest dictionary word at the current position.
- greedy-shortest: always taking the shortest dictionary word at the current position.
- covers-not-splits: checking that every character is covered by some word occurrence, not that the words split s.

## hint_seeds
- L1: Picking a word at the start can block a later split. What smaller question could you answer for every prefix?
- L2: Find a valid split of the smallest failing input by hand, or show none exists.
- L3: Check whether you ever try more than one word at a position.
- L4: ok[0] = True; ok[i] = True if some word w ends at i with ok[i − len(w)] True; return ok[len(s)].

```python reference
class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        ok = [True] + [False] * len(s)
        for i in range(1, len(s) + 1):
            ok[i] = any(len(w) <= i and ok[i - len(w)] and s[i - len(w):i] == w for w in wordDict)
        return ok[-1]
```

```python brute
class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        words = set(wordDict)
        def can(rest):
            if not rest:
                return True
            return any(rest[:k] in words and can(rest[k:]) for k in range(1, len(rest) + 1))
        return can(s)
```

```python generators
def gen_s(rng, n):
    words = list({''.join(rng.choice('ab') for _ in range(rng.randint(1, 3))) for _ in range(rng.randint(1, 4))})
    return {'s': ''.join(rng.choice('ab') for _ in range(rng.randint(1, 7))), 'wordDict': words}

def gen_built(rng, n):
    words = list({''.join(rng.choice('ab') for _ in range(rng.randint(1, 3))) for _ in range(rng.randint(1, 4))})
    return {'s': ''.join(rng.choice(words) for _ in range(rng.randint(1, 4))), 'wordDict': words}

def valid(inp):
    w = inp['wordDict']
    return 1 <= len(inp['s']) <= 300 and len(w) >= 1 and len(set(w)) == len(w) and all(w)
```

```json examples
[
  {"input": {"s": "leetcode", "wordDict": ["leet", "code"]}, "output": true},
  {"input": {"s": "applepenapple", "wordDict": ["apple", "pen"]}, "output": true},
  {"input": {"s": "catsandog", "wordDict": ["cats", "dog", "sand", "and", "cat"]}, "output": false}
]
```

```python bug
# greedy-longest
class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        i = 0
        while i < len(s):
            fits = [w for w in wordDict if s.startswith(w, i)]
            if not fits:
                return False
            i += max(map(len, fits))
        return True
```

```python bug
# greedy-shortest
class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        i = 0
        while i < len(s):
            fits = [w for w in wordDict if s.startswith(w, i)]
            if not fits:
                return False
            i += min(map(len, fits))
        return True
```

```python bug
# covers-not-splits
class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        covered = [False] * len(s)
        for w in wordDict:
            for i in range(len(s) - len(w) + 1):
                if s[i:i + len(w)] == w:
                    for k in range(i, i + len(w)):
                        covered[k] = True
        return all(covered)
```
