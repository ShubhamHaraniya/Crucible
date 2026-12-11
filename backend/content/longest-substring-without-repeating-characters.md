---
slug: longest-substring-without-repeating-characters
title: Longest Substring Without Repeating Characters
pattern: Sliding Window
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: lengthOfLongestSubstring
  params: [{name: s, type: str}]
  returns: int
  compare: exact
mistake_tags: [window-left-moves-back, off-by-one-length, window-reset-too-far]
mistake_families: [state-update, off-by-one, state-update]
complexity: {time: 'O(n)', space: 'O(k) for k distinct characters'}
---

## summary
Given a string, return the length of the longest run of consecutive characters in which no character repeats.

## constraints
- 0 ≤ s.length ≤ 5·10^4
- Letters, digits, symbols and spaces

## pattern
Sliding window. The answer is a contiguous stretch, and whether a stretch is valid only depends on what is inside it, so a window with two edges that only move forward can scan every candidate in one pass.

## key_insight
When the right edge reaches a character already inside the window, the left edge jumps to just past that character's previous position. It never needs to move further, and it must never move back.

## invariant
The window s[left..right] holds no repeated character, and left never decreases. Executable: after each step, `len(set(s[left:right+1])) == right - left + 1` and `left >= previous left`.

## approach
1. Keep `last[c]`, the most recent index of each character.
2. For each `right`, if `c` was seen at an index inside the window, set `left = max(left, last[c] + 1)`.
3. Record `last[c] = right` and update `best = max(best, right - left + 1)`.

Time O(n), space O(k) for k distinct characters.

## edge_cases
- Empty string: 0.
- One character: 1.
- All the same character: 1.
- A repeat whose earlier copy is already outside the window, such as "abba".
- Spaces and digits count as characters.

## mistakes
- window-left-moves-back: `left = last[c] + 1` without `max`. On "abba", left jumps back from 2 to 1 and the window "bba" holds two b's.
- off-by-one-length: measuring `right - left` instead of `right - left + 1`, so every answer is one short.
- window-reset-too-far: clearing the whole window and restarting at `right` on a repeat. On "dvdf" this returns 2 instead of 3.

## related
- longest-repeating-character-replacement
- minimum-window-substring
- permutation-in-string

## hint_seeds
- L1: This is a sliding-window problem. Think about what each edge of the window is allowed to do when a repeat appears.
- L2: Trace your code on "abba". What is left when right reaches index 3?
- L3: The line that moves left can send it backward. A window's left edge should never move left.
- L4: Remember the last index of each character; on a repeat, move left to one past that index only if that is further right than where left already is.

```python reference
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        left = best = 0
        for right, c in enumerate(s):
            if c in last:
                left = max(left, last[c] + 1)
            last[c] = right
            best = max(best, right - left + 1)
        return best
```

```python brute
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        best = 0
        for i in range(len(s)):
            for j in range(i, len(s)):
                if len(set(s[i:j + 1])) == j - i + 1:
                    best = max(best, j - i + 1)
        return best
```

```python generators
def gen_small_alphabet(rng, n):
    k = rng.randint(1, 3)
    return {'s': ''.join(rng.choice('abc'[:k]) for _ in range(rng.randint(0, n + 2)))}

def gen_mirror(rng, n):
    half = ''.join(rng.choice('abcd') for _ in range(rng.randint(1, max(1, n // 2))))
    return {'s': half + half[::-1] + rng.choice(['', 'x', 'ab'])}

def gen_wide(rng, n):
    alphabet = 'abcdefghij0123 '
    return {'s': ''.join(rng.choice(alphabet) for _ in range(rng.randint(0, n * 2)))}

def valid(inp):
    s = inp['s']
    return isinstance(s, str) and len(s) <= 50000 and all(32 <= ord(c) < 127 for c in s)
```

```json examples
[
  {"input": {"s": "tmmzuxt"}, "output": 5},
  {"input": {"s": "aab"}, "output": 2},
  {"input": {"s": "pwwkew"}, "output": 3}
]
```

```json edge
[
  {"input": {"s": ""}, "output": 0},
  {"input": {"s": " "}, "output": 1},
  {"input": {"s": "bbbbb"}, "output": 1},
  {"input": {"s": "abba"}, "output": 2},
  {"input": {"s": "dvdf"}, "output": 3}
]
```

```python bug
# window-left-moves-back
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        left = best = 0
        for right, c in enumerate(s):
            if c in last:
                left = last[c] + 1
            last[c] = right
            best = max(best, right - left + 1)
        return best
```

```python bug
# off-by-one-length
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        left = best = 0
        for right, c in enumerate(s):
            if c in last:
                left = max(left, last[c] + 1)
            last[c] = right
            best = max(best, right - left)
        return best
```

```python bug
# window-reset-too-far
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        seen = set()
        best = 0
        for c in s:
            if c in seen:
                seen = set()
            seen.add(c)
            best = max(best, len(seen))
        return best
```

```python invariants
def window_left_moves_back(steps, inp, result):
    """The window's left edge never moves backward."""
    lefts = [s['locals']['left'] for s in steps if isinstance(s['locals'].get('left'), int)]
    return all(a <= b for a, b in zip(lefts, lefts[1:]))

def off_by_one_length(steps, inp, result):
    """Any non-empty string has a repeat-free run of length at least 1."""
    return not inp['s'] or result >= 1
```
