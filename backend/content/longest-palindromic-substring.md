---
slug: longest-palindromic-substring
title: Longest Palindromic Substring
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: longestPalindrome
  params: [{name: s, type: str}]
  returns: str
  compare: checker
mistake_tags: [odd-centers-only, ends-only-check, first-char-default]
mistake_families: [partial-check, partial-check, partial-check]
complexity: {time: 'O(n²)', space: 'O(1)'}
---

## summary
Return the longest substring of s that reads the same forwards and backwards. Any one of several equally long answers is accepted.

## constraints
- 1 ≤ s.length ≤ 1000
- Digits and English letters

## pattern
Expand around centres (or 2-D DP).

## key_insight
Every palindrome has a centre: one character (odd length) or the gap between two (even length). Expanding from each of the 2n − 1 centres finds them all.

## invariant
During expansion, s[l + 1:r] is a palindrome. Executable: the output is a palindromic substring as long as any other.

## approach
1. For each i, expand(i, i) and expand(i, i + 1) while s[l] == s[r].
2. Keep the longest.

Time O(n²), space O(1).

## edge_cases
- One character.
- Even-length answer.
- Whole string is a palindrome.

## related
- palindromic-substrings

## mistakes
- odd-centers-only: expanding only around single characters, so even-length palindromes like "abba" are missed.
- ends-only-check: treating s[i:j] as a palindrome when only its two end characters match.
- first-char-default: only checking palindromes centred at the very start of the string.

## hint_seeds
- L1: Every palindrome is symmetric around something. What could that centre be?
- L2: List the palindromes in the smallest failing string by hand. Which one does your code miss?
- L3: Check which centres you expand from and how you confirm a palindrome.
- L4: Expand from all 2n − 1 centres (each character and each gap) while the ends match, keeping the longest span.

```python reference
class Solution:
    def longestPalindrome(self, s: str) -> str:
        best = ''
        for i in range(len(s)):
            for l, r in ((i, i), (i, i + 1)):
                while l >= 0 and r < len(s) and s[l] == s[r]:
                    l, r = l - 1, r + 1
                if r - l - 1 > len(best):
                    best = s[l + 1:r]
        return best
```

```python brute
class Solution:
    def longestPalindrome(self, s: str) -> str:
        best = s[0]
        for i in range(len(s)):
            for j in range(i + 1, len(s) + 1):
                if s[i:j] == s[i:j][::-1] and j - i > len(best):
                    best = s[i:j]
        return best
```

```python generators
def gen_s(rng, n):
    return {'s': ''.join(rng.choice('ab') for _ in range(rng.randint(1, 8)))}

def gen_abc(rng, n):
    return {'s': ''.join(rng.choice('abc') for _ in range(rng.randint(1, 8)))}

def valid(inp):
    return 1 <= len(inp['s']) <= 1000
```

```json examples
[
  {"input": {"s": "babad"}, "output": "bab"},
  {"input": {"s": "cbbd"}, "output": "bb"}
]
```
```python checker
def check(inp, got):
    s = inp['s']
    best = max(j - i for i in range(len(s)) for j in range(i + 1, len(s) + 1) if s[i:j] == s[i:j][::-1])
    return isinstance(got, str) and got in s and got == got[::-1] and len(got) == best
```


```python bug
# odd-centers-only
class Solution:
    def longestPalindrome(self, s: str) -> str:
        best = ''
        for i in range(len(s)):
            l, r = i, i
            while l >= 0 and r < len(s) and s[l] == s[r]:
                l, r = l - 1, r + 1
            if r - l - 1 > len(best):
                best = s[l + 1:r]
        return best
```

```python bug
# ends-only-check
class Solution:
    def longestPalindrome(self, s: str) -> str:
        best = s[0]
        for i in range(len(s)):
            for j in range(i + 1, len(s)):
                if s[i] == s[j] and j - i + 1 > len(best):
                    best = s[i:j + 1]
        return best
```

```python bug
# first-char-default
class Solution:
    def longestPalindrome(self, s: str) -> str:
        best = s[0]
        for i in range(len(s)):
            for l, r in ((i - 1, i + 1), (i, i + 1)):
                if l >= 0 and r < len(s) and s[l] == s[r] and r - l + 1 > len(best) and i == 0:
                    best = s[l:r + 1]
        return best
```
