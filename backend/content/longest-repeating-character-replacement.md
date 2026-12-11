---
slug: longest-repeating-character-replacement
title: Longest Repeating Character Replacement
pattern: Sliding Window
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: characterReplacement
  params: [{name: s, type: str}, {name: k, type: int}]
  returns: int
  compare: exact
mistake_tags: [shrinks-too-early, never-shrinks, window-reset-too-far]
mistake_families: [wrong-comparison, state-update, state-update]
complexity: {time: 'O(n)', space: 'O(26)'}
---

## summary
You may change at most k letters of an uppercase string. Return the length of the longest stretch that can be made all one letter.

## constraints
- 1 ≤ s.length ≤ 10^5
- s holds uppercase English letters
- 0 ≤ k ≤ s.length

## pattern
Sliding window. A window is fine while (window length − count of its most common letter) ≤ k.

## key_insight
Only the most frequent letter in the window matters: everything else must be replaced. Grow the right edge, and move the left edge one step whenever the window needs more than k changes.

## invariant
After each step, s[left..right] needs at most k replacements. Executable: (right − left + 1) − max count in the window ≤ k.

## approach
1. Count letters in the window and track the highest count seen.
2. Add s[right]; if (right − left + 1) − maxf > k, drop s[left] and move left once.
3. The answer is the largest window length seen.

Time O(n), space O(26).

## edge_cases
- k = 0: the longest run of one letter.
- k at least the string length: the whole string.
- One letter.

## mistakes
- shrinks-too-early: using ≥ k instead of > k, so a window that needs exactly k changes is rejected.
- never-shrinks: never moving left, so windows needing more than k changes are counted.
- window-reset-too-far: restarting the window at right on a bad step, which throws away a valid suffix.

## related
- longest-substring-without-repeating-characters
- permutation-in-string

## hint_seeds
- L1: Inside a window, which letters must be replaced? How many is that, in terms of counts?
- L2: Try the smallest failing input by hand. What is the longest window that needs at most k changes?
- L3: Look at the condition that shrinks your window and what the shrink does.
- L4: Grow the window to the right; when its length minus its most frequent letter's count exceeds k, move the left edge by one.

```python reference
class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        count = {}
        left = maxf = best = 0
        for right, c in enumerate(s):
            count[c] = count.get(c, 0) + 1
            maxf = max(maxf, count[c])
            if right - left + 1 - maxf > k:
                count[s[left]] -= 1
                left += 1
            best = max(best, right - left + 1)
        return best
```

```python brute
class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        best = 0
        for i in range(len(s)):
            for j in range(i, len(s)):
                w = s[i:j + 1]
                if len(w) - max(w.count(c) for c in set(w)) <= k:
                    best = max(best, len(w))
        return best
```

```python generators
def gen_two(rng, n):
    s = ''.join(rng.choice('AB') for _ in range(rng.randint(1, n + 1)))
    return {'s': s, 'k': rng.randint(0, min(2, len(s)))}

def gen_three(rng, n):
    s = ''.join(rng.choice('ABC') for _ in range(rng.randint(1, n + 1)))
    return {'s': s, 'k': rng.randint(0, min(3, len(s)))}

def valid(inp):
    s, k = inp['s'], inp['k']
    return isinstance(s, str) and 1 <= len(s) <= 100000 and s.isupper() and s.isalpha() and 0 <= k <= len(s)
```

```json examples
[
  {"input": {"s": "ABAB", "k": 2}, "output": 4},
  {"input": {"s": "AABABBA", "k": 1}, "output": 4}
]
```

```json edge
[
  {"input": {"s": "A", "k": 0}, "output": 1},
  {"input": {"s": "ABBB", "k": 0}, "output": 3}
]
```

```python bug
# shrinks-too-early
class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        count = {}
        left = maxf = best = 0
        for right, c in enumerate(s):
            count[c] = count.get(c, 0) + 1
            maxf = max(maxf, count[c])
            if right - left + 1 - maxf >= k and right - left + 1 - maxf > 0:
                count[s[left]] -= 1
                left += 1
            best = max(best, right - left + 1)
        return best
```

```python bug
# never-shrinks
class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        return len(s)
```

```python bug
# window-reset-too-far
class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        count = {}
        left = best = 0
        for right, c in enumerate(s):
            count[c] = count.get(c, 0) + 1
            if right - left + 1 - max(count.values()) > k:
                count = {c: 1}
                left = right
            best = max(best, right - left + 1)
        return best
```
