---
slug: counting-bits
title: Counting Bits
pattern: Bit Manipulation
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: countBits
  params: [{name: n, type: int}]
  returns: 'List[int]'
  compare: exact
mistake_tags: [forgets-low-bit, stops-before-n, previous-plus-one]
mistake_families: [arithmetic, off-by-one, wrong-model]
complexity: {time: 'O(n)', space: 'O(1) besides the output'}
---

## summary
For every i from 0 to n, return the number of 1 bits in i.

## constraints
- 0 ≤ n ≤ 10^5
- Aim for O(n)

## pattern
DP over bits.

## key_insight
i >> 1 drops the last bit of i, and its count is already known, so ans[i] = ans[i >> 1] + (i & 1).

## invariant
ans[k] is correct for every k < i. Executable: equals [bin(i).count("1") for i in range(n + 1)].

## approach
1. ans = [0] * (n + 1).
2. For i in 1..n: ans[i] = ans[i >> 1] + (i & 1).

Time O(n).

## edge_cases
- n = 0 → [0].
- Powers of two.
- Numbers just below a power of two.

## related
- number-of-1-bits

## mistakes
- forgets-low-bit: using ans[i >> 1] without adding the lowest bit.
- stops-before-n: returning counts for 0..n − 1 only.
- previous-plus-one: assuming each number has one more 1 bit than the previous one.

## hint_seeds
- L1: How does the binary form of i relate to the binary form of i // 2?
- L2: Write the binary forms for 0..n of the smallest failing n.
- L3: Check the length of your result and what you add to the smaller answer.
- L4: Build the answers from 1 upward: each number's count is the count of the number with its last bit dropped, plus one if that last bit is set. Cover 0 through n.

```python reference
class Solution:
    def countBits(self, n: int) -> List[int]:
        ans = [0] * (n + 1)
        for i in range(1, n + 1):
            ans[i] = ans[i >> 1] + (i & 1)
        return ans
```

```python brute
class Solution:
    def countBits(self, n: int) -> List[int]:
        return [bin(i).count('1') for i in range(n + 1)]
```

```python generators
def gen_n(rng, n):
    return {'n': rng.randint(0, 20)}

def valid(inp):
    return 0 <= inp['n'] <= 100000
```

```json examples
[
  {"input": {"n": 2}, "output": [0, 1, 1]},
  {"input": {"n": 5}, "output": [0, 1, 1, 2, 1, 2]}
]
```

```python bug
# forgets-low-bit
class Solution:
    def countBits(self, n: int) -> List[int]:
        ans = [0] * (n + 1)
        for i in range(1, n + 1):
            ans[i] = ans[i >> 1] or 1
        return ans
```

```python bug
# stops-before-n
class Solution:
    def countBits(self, n: int) -> List[int]:
        ans = [0] * max(n, 1)
        for i in range(1, n):
            ans[i] = ans[i >> 1] + (i & 1)
        return ans
```

```python bug
# previous-plus-one
class Solution:
    def countBits(self, n: int) -> List[int]:
        ans = [0] * (n + 1)
        for i in range(1, n + 1):
            ans[i] = ans[i - 1] + 1 if i % 2 else ans[i - 1]
        return ans
```
