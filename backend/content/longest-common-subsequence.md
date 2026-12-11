---
slug: longest-common-subsequence
title: Longest Common Subsequence
pattern: 2-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: longestCommonSubsequence
  params: [{name: text1, type: str}, {name: text2, type: str}]
  returns: int
  compare: exact
mistake_tags: [substring-not-subsequence, match-max-not-diagonal, counts-common-letters]
mistake_families: [wrong-model, reuse, wrong-model]
complexity: {time: 'O(n1·n2)', space: 'O(min(n1, n2))'}
---

## summary
Return the length of the longest subsequence common to both strings (characters in order, not necessarily adjacent).

## constraints
- 1 ≤ text1.length, text2.length ≤ 1000
- Lowercase English letters

## pattern
2-D DP over prefixes.

## key_insight
Compare the last characters: if they match, both can end the common subsequence (diagonal + 1); otherwise drop one of them (max of up, left).

## invariant
dp[i][j] is the LCS of text1[:i] and text2[:j]. Executable: matches a brute-force recursion.

## approach
1. dp is (n1 + 1) × (n2 + 1) zeros.
2. dp[i][j] = dp[i−1][j−1] + 1 if chars match, else max(dp[i−1][j], dp[i][j−1]).
3. Return dp[n1][n2].

Time O(n1·n2).

## edge_cases
- No common letters → 0.
- Same letters in a different order.
- One string inside the other.

## related
- longest-increasing-subsequence
- edit-distance

## mistakes
- substring-not-subsequence: resetting to 0 on a mismatch, which measures the longest common substring.
- match-max-not-diagonal: on a match taking max(left, up) + 1, which can reuse a character.
- counts-common-letters: counting shared letters with multiplicity, ignoring order.

## hint_seeds
- L1: Look at the last character of each string. What are your options when they match, and when they do not?
- L2: Fill the table for the smallest failing pair by hand. Which cell differs from yours?
- L3: Check what you do on a mismatch and which cell you add 1 to on a match.
- L4: dp[i][j] = dp[i−1][j−1] + 1 when the characters match, else max(dp[i−1][j], dp[i][j−1]).

```python reference
class Solution:
    def longestCommonSubsequence(self, text1: str, text2: str) -> int:
        prev = [0] * (len(text2) + 1)
        for a in text1:
            cur = [0]
            for j, b in enumerate(text2):
                cur.append(prev[j] + 1 if a == b else max(prev[j + 1], cur[j]))
            prev = cur
        return prev[-1]
```

```python brute
class Solution:
    def longestCommonSubsequence(self, text1: str, text2: str) -> int:
        def lcs(i, j):
            if i == len(text1) or j == len(text2):
                return 0
            if text1[i] == text2[j]:
                return 1 + lcs(i + 1, j + 1)
            return max(lcs(i + 1, j), lcs(i, j + 1))
        return lcs(0, 0)
```

```python generators
def gen_pair(rng, n):
    w = lambda: ''.join(rng.choice('abc') for _ in range(rng.randint(1, 6)))
    return {'text1': w(), 'text2': w()}

def valid(inp):
    return 1 <= len(inp['text1']) <= 1000 and 1 <= len(inp['text2']) <= 1000
```

```json examples
[
  {"input": {"text1": "abcde", "text2": "ace"}, "output": 3},
  {"input": {"text1": "abc", "text2": "def"}, "output": 0}
]
```

```python bug
# substring-not-subsequence
class Solution:
    def longestCommonSubsequence(self, text1: str, text2: str) -> int:
        best = 0
        prev = [0] * (len(text2) + 1)
        for a in text1:
            cur = [0]
            for j, b in enumerate(text2):
                cur.append(prev[j] + 1 if a == b else 0)
            best = max(best, max(cur))
            prev = cur
        return best
```

```python bug
# match-max-not-diagonal
class Solution:
    def longestCommonSubsequence(self, text1: str, text2: str) -> int:
        prev = [0] * (len(text2) + 1)
        for a in text1:
            cur = [0]
            for j, b in enumerate(text2):
                cur.append(max(prev[j + 1], cur[j]) + 1 if a == b else max(prev[j + 1], cur[j]))
            prev = cur
        return prev[-1]
```

```python bug
# counts-common-letters
class Solution:
    def longestCommonSubsequence(self, text1: str, text2: str) -> int:
        return sum((collections.Counter(text1) & collections.Counter(text2)).values())
```
