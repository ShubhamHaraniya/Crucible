---
slug: minimum-window-substring
title: Minimum Window Substring
pattern: Sliding Window
difficulty: Hard
lists: [nc75, nc150]
schema:
  fn: minWindow
  params: [{name: s, type: str}, {name: t, type: str}]
  returns: str
  compare: checker
mistake_tags: [ignores-duplicate-chars, never-shrinks, slice-off-by-one]
mistake_families: [duplicates, state-update, off-by-one]
complexity: {time: 'O(|s| + |t|)', space: 'O(k) for k distinct characters'}
---

## summary
Return the shortest stretch of s that contains every character of t, counting repeats. Return "" if there is none.

## constraints
- 1 ≤ s.length, t.length ≤ 10^5
- Upper- and lowercase English letters
- The answer is unique when it exists

## pattern
Sliding window with counts. Grow until the window covers t, then shrink from the left while it still covers t.

## key_insight
Track how many of t's character requirements are fully met. When all are met, the window is valid; shrink it as far as it stays valid and record the best.

## invariant
`have` equals the number of distinct characters whose count in the window reaches the count in t. Executable: the window is valid exactly when have == len(need).

## approach
1. need = counts of t; expand right, updating window counts and `have`.
2. While have == len(need): record the window if shorter, then remove s[left] and move left.
3. Return the best window, or "".

Time O(|s| + |t|).

## edge_cases
- t longer than s: "".
- t has repeated letters: "aa" needs two a's.
- The whole of s is the answer.

## mistakes
- ignores-duplicate-chars: checking only which letters appear, so "aa" is treated like "a".
- never-shrinks: returning the first covering window without moving the left edge.
- slice-off-by-one: slicing s[left:right] instead of s[left:right + 1].

## related
- longest-substring-without-repeating-characters
- permutation-in-string

## hint_seeds
- L1: Grow a window until it covers t, then try to make it smaller. What tells you it still covers t?
- L2: For the smallest failing input, list every window that contains t. Which is shortest?
- L3: Your coverage check, your shrinking, or the slice you return is off.
- L4: Count what t needs; expand right until every count is met, then shrink from the left while still covered, recording the shortest window.

```python reference
class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = Counter(t)
        window = {}
        have, left, best = 0, 0, (float('inf'), 0, 0)
        for right, c in enumerate(s):
            window[c] = window.get(c, 0) + 1
            if c in need and window[c] == need[c]:
                have += 1
            while have == len(need):
                if right - left + 1 < best[0]:
                    best = (right - left + 1, left, right)
                d = s[left]
                window[d] -= 1
                if d in need and window[d] < need[d]:
                    have -= 1
                left += 1
        return '' if best[0] == float('inf') else s[best[1]:best[2] + 1]
```

```python brute
class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = Counter(t)
        best = ''
        for i in range(len(s)):
            for j in range(i, len(s)):
                w = Counter(s[i:j + 1])
                if all(w[c] >= n for c, n in need.items()):
                    if not best or j - i + 1 < len(best):
                        best = s[i:j + 1]
                    break
        return best
```

```python checker
def check(inp, got):
    s, t = inp['s'], inp['t']
    need = Counter(t)
    shortest = None
    for i in range(len(s)):
        for j in range(i, len(s)):
            w = Counter(s[i:j + 1])
            if all(w[c] >= n for c, n in need.items()):
                if shortest is None or j - i + 1 < shortest:
                    shortest = j - i + 1
                break
    if shortest is None:
        return got == ''
    if not isinstance(got, str) or len(got) != shortest or got not in s:
        return False
    g = Counter(got)
    return all(g[c] >= n for c, n in need.items())
```

```python generators
def gen_small(rng, n):
    s = ''.join(rng.choice('abc') for _ in range(rng.randint(1, n + 2)))
    t = ''.join(rng.choice('abc') for _ in range(rng.randint(1, 3)))
    return {'s': s, 't': t}

def gen_dupes(rng, n):
    s = ''.join(rng.choice('aab') for _ in range(rng.randint(1, n + 2)))
    return {'s': s, 't': rng.choice(['aa', 'ab', 'aab', 'b'])}

def valid(inp):
    s, t = inp['s'], inp['t']
    return isinstance(s, str) and isinstance(t, str) and 1 <= len(s) <= 100000 and 1 <= len(t) <= 100000 \
        and s.isalpha() and t.isalpha()
```

```json examples
[
  {"input": {"s": "ADOBECODEBANC", "t": "ABC"}, "output": "BANC"},
  {"input": {"s": "a", "t": "a"}, "output": "a"},
  {"input": {"s": "a", "t": "aa"}, "output": ""}
]
```

```python bug
# ignores-duplicate-chars
class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = set(t)
        best = ''
        for i in range(len(s)):
            for j in range(i, len(s)):
                if need <= set(s[i:j + 1]):
                    if not best or j - i + 1 < len(best):
                        best = s[i:j + 1]
                    break
        return best
```

```python bug
# never-shrinks
class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = Counter(t)
        for j in range(len(s)):
            w = Counter(s[:j + 1])
            if all(w[c] >= n for c, n in need.items()):
                return s[:j + 1]
        return ''
```

```python bug
# slice-off-by-one
class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = Counter(t)
        window = {}
        have, left, best = 0, 0, (float('inf'), 0, 0)
        for right, c in enumerate(s):
            window[c] = window.get(c, 0) + 1
            if c in need and window[c] == need[c]:
                have += 1
            while have == len(need):
                if right - left + 1 < best[0]:
                    best = (right - left + 1, left, right)
                d = s[left]
                window[d] -= 1
                if d in need and window[d] < need[d]:
                    have -= 1
                left += 1
        return '' if best[0] == float('inf') else s[best[1]:best[2]]
```
