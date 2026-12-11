---
slug: palindromic-substrings
title: Palindromic Substrings
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: countSubstrings
  params: [{name: s, type: str}]
  returns: int
  compare: exact
mistake_tags: [odd-centers-only, counts-distinct, skips-single-chars]
mistake_families: [partial-check, duplicates, off-by-one]
complexity: {time: 'O(n²)', space: 'O(1)'}
---

## summary
Return how many substrings of s (counted by position) are palindromes.

## constraints
- 1 ≤ s.length ≤ 1000
- Lowercase English letters

## pattern
Expand around centres.

## key_insight
Each expansion step from a centre that still matches is exactly one more palindrome; summing over all 2n − 1 centres counts them all.

## invariant
Each (l, r) visited while s[l] == s[r] is a distinct palindromic substring. Executable: matches checking every substring.

## approach
1. For each of the 2n − 1 centres, expand while the ends match, adding 1 per step.

Time O(n²).

## edge_cases
- "aaa" → 6 (repeats count separately).
- One character → 1.
- No repeated letters → n.

## related
- longest-palindromic-substring

## mistakes
- odd-centers-only: expanding only around single characters, so even-length palindromes are not counted.
- counts-distinct: counting each distinct palindrome once instead of every occurrence.
- skips-single-chars: not counting one-character substrings.

## hint_seeds
- L1: How many palindromes are centred at one position, and how can you count them while expanding?
- L2: List every palindromic substring of the smallest failing string, with positions.
- L3: Check which centres you use, whether duplicates count, and whether single letters count.
- L4: For each of the 2n − 1 centres, expand while the ends match and add one for every successful step (including the single letter itself).

```python reference
class Solution:
    def countSubstrings(self, s: str) -> int:
        count = 0
        for i in range(len(s)):
            for l, r in ((i, i), (i, i + 1)):
                while l >= 0 and r < len(s) and s[l] == s[r]:
                    count += 1
                    l, r = l - 1, r + 1
        return count
```

```python brute
class Solution:
    def countSubstrings(self, s: str) -> int:
        return sum(s[i:j] == s[i:j][::-1] for i in range(len(s)) for j in range(i + 1, len(s) + 1))
```

```python generators
def gen_s(rng, n):
    return {'s': ''.join(rng.choice('ab') for _ in range(rng.randint(1, 8)))}

def valid(inp):
    return 1 <= len(inp['s']) <= 1000
```

```json examples
[
  {"input": {"s": "abc"}, "output": 3},
  {"input": {"s": "aaa"}, "output": 6}
]
```

```python bug
# odd-centers-only
class Solution:
    def countSubstrings(self, s: str) -> int:
        count = 0
        for i in range(len(s)):
            l, r = i, i
            while l >= 0 and r < len(s) and s[l] == s[r]:
                count += 1
                l, r = l - 1, r + 1
        return count
```

```python bug
# counts-distinct
class Solution:
    def countSubstrings(self, s: str) -> int:
        return len({s[i:j] for i in range(len(s)) for j in range(i + 1, len(s) + 1) if s[i:j] == s[i:j][::-1]})
```

```python bug
# skips-single-chars
class Solution:
    def countSubstrings(self, s: str) -> int:
        count = 0
        for i in range(len(s)):
            for l, r in ((i - 1, i + 1), (i, i + 1)):
                while l >= 0 and r < len(s) and s[l] == s[r]:
                    count += 1
                    l, r = l - 1, r + 1
        return count
```
