---
slug: decode-ways
title: Decode Ways
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: numDecodings
  params: [{name: s, type: str}]
  returns: int
  compare: exact
mistake_tags: [zero-as-letter, two-digit-range, leading-zero-pair]
mistake_families: [edge-input, wrong-comparison, edge-input]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Letters A–Z map to "1"–"26". Given a digit string, return how many ways it can be decoded.

## constraints
- 1 ≤ s.length ≤ 100
- s holds digits only and may contain leading zeros

## pattern
1-D DP (like Climbing Stairs, with conditions).

## key_insight
The last letter uses either one digit (valid if not "0") or two digits (valid if they form 10–26). Add the ways for whatever is left.

## invariant
After position i, cur = ways to decode s[:i + 1]. Executable: matches trying every split into 1- and 2-digit pieces.

## approach
1. prev, cur = 1, (s[0] != "0").
2. For i ≥ 1: nxt = cur if s[i] != "0", plus prev if 10 ≤ int(s[i − 1:i + 1]) ≤ 26.
3. Return cur.

Time O(n).

## edge_cases
- Leading "0" → 0.
- "10", "20" (the zero must pair).
- "27" (only one way).

## related
- climbing-stairs

## mistakes
- zero-as-letter: decoding "0" on its own as a letter.
- two-digit-range: accepting any two-digit number up to 29 as a letter.
- leading-zero-pair: accepting pairs like "06" as a letter.

## hint_seeds
- L1: The last letter takes one or two digits. When is each option allowed?
- L2: List every decoding of the smallest failing string by hand.
- L3: Check how you treat "0" alone and which two-digit numbers you accept.
- L4: ways(i) = ways(i − 1) if s[i] is not "0", plus ways(i − 2) if s[i − 1:i + 1] is between 10 and 26.

```python reference
class Solution:
    def numDecodings(self, s: str) -> int:
        prev, cur = 1, int(s[0] != '0')
        for i in range(1, len(s)):
            nxt = cur if s[i] != '0' else 0
            if 10 <= int(s[i - 1:i + 1]) <= 26:
                nxt += prev
            prev, cur = cur, nxt
        return cur
```

```python brute
class Solution:
    def numDecodings(self, s: str) -> int:
        def ways(i):
            if i == len(s):
                return 1
            total = 0
            if s[i] != '0':
                total += ways(i + 1)
                if i + 1 < len(s) and int(s[i:i + 2]) <= 26:
                    total += ways(i + 2)
            return total
        return ways(0)
```

```python generators
def gen_s(rng, n):
    return {'s': ''.join(rng.choice('0123456789') for _ in range(rng.randint(1, 8)))}

def gen_small_digits(rng, n):
    return {'s': ''.join(rng.choice('01226') for _ in range(rng.randint(1, 8)))}

def valid(inp):
    return 1 <= len(inp['s']) <= 100 and inp['s'].isdigit()
```

```json examples
[
  {"input": {"s": "12"}, "output": 2},
  {"input": {"s": "226"}, "output": 3},
  {"input": {"s": "06"}, "output": 0}
]
```

```python bug
# zero-as-letter
class Solution:
    def numDecodings(self, s: str) -> int:
        prev, cur = 1, 1
        for i in range(1, len(s)):
            nxt = cur
            if 10 <= int(s[i - 1:i + 1]) <= 26:
                nxt += prev
            prev, cur = cur, nxt
        return cur
```

```python bug
# two-digit-range
class Solution:
    def numDecodings(self, s: str) -> int:
        prev, cur = 1, int(s[0] != '0')
        for i in range(1, len(s)):
            nxt = cur if s[i] != '0' else 0
            if 10 <= int(s[i - 1:i + 1]) <= 29:
                nxt += prev
            prev, cur = cur, nxt
        return cur
```

```python bug
# leading-zero-pair
class Solution:
    def numDecodings(self, s: str) -> int:
        prev, cur = 1, int(s[0] != '0')
        for i in range(1, len(s)):
            nxt = cur if s[i] != '0' else 0
            if int(s[i - 1:i + 1]) <= 26:
                nxt += prev
            prev, cur = cur, nxt
        return cur
```
