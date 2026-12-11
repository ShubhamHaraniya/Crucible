---
slug: number-of-1-bits
title: Number of 1 Bits
pattern: Bit Manipulation
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: hammingWeight
  params: [{name: n, type: int}]
  returns: int
  compare: exact
mistake_tags: [last-bit-only, drops-top-bit, bit-length]
mistake_families: [partial-check, off-by-one, wrong-model]
complexity: {time: 'O(number of 1 bits)', space: 'O(1)'}
---

## summary
Return the number of 1 bits in the binary form of a positive integer.

## constraints
- 1 ≤ n ≤ 2^31 - 1

## pattern
Bit tricks.

## key_insight
n & (n − 1) clears the lowest set bit, so counting how many times you can do it before n is 0 counts the 1 bits.

## invariant
Each loop step removes exactly one 1 bit. Executable: equals bin(n).count("1").

## approach
1. count = 0.
2. While n: n &= n − 1; count += 1.

Time O(number of 1 bits).

## edge_cases
- Powers of two (1 bit).
- 2^31 − 1 (31 bits).
- n = 1.

## related
- counting-bits
- reverse-bits

## mistakes
- last-bit-only: returning only the lowest bit.
- drops-top-bit: looping while n > 1, so the highest 1 bit is never counted.
- bit-length: returning how many bits n has rather than how many are 1.

## hint_seeds
- L1: What does n & (n − 1) do to the binary form of n?
- L2: Write the smallest failing n in binary and count its 1s.
- L3: Check your loop condition and what you count.
- L4: Repeat n &= n − 1 until n is 0, counting the steps.

```python reference
class Solution:
    def hammingWeight(self, n: int) -> int:
        count = 0
        while n:
            n &= n - 1
            count += 1
        return count
```

```python brute
class Solution:
    def hammingWeight(self, n: int) -> int:
        return bin(n).count('1')
```

```python generators
def gen_n(rng, n):
    return {'n': rng.randint(1, 2 ** rng.randint(1, 31) - 1)}

def valid(inp):
    return 1 <= inp['n'] <= 2 ** 31 - 1
```

```json examples
[
  {"input": {"n": 11}, "output": 3},
  {"input": {"n": 128}, "output": 1},
  {"input": {"n": 2147483645}, "output": 30}
]
```

```python bug
# last-bit-only
class Solution:
    def hammingWeight(self, n: int) -> int:
        return n & 1
```

```python bug
# drops-top-bit
class Solution:
    def hammingWeight(self, n: int) -> int:
        count = 0
        while n > 1:
            count += n & 1
            n >>= 1
        return count
```

```python bug
# bit-length
class Solution:
    def hammingWeight(self, n: int) -> int:
        return n.bit_length()
```
