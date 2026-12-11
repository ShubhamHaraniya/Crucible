---
slug: sum-of-two-integers
title: Sum of Two Integers
pattern: Bit Manipulation
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: getSum
  params: [{name: a, type: int}, {name: b, type: int}]
  returns: int
  compare: exact
mistake_tags: [xor-no-carry, or-not-add, one-carry-pass]
mistake_families: [arithmetic, arithmetic, arithmetic]
complexity: {time: 'O(1) (at most 32 rounds)', space: 'O(1)'}
---

## summary
Return a + b without using + or −.

## constraints
- -1000 ≤ a, b ≤ 1000
- Do not use + or -

## pattern
Bit manipulation with a 32-bit mask.

## key_insight
a ^ b adds without carries; (a & b) << 1 is the carries. Repeat until there are no carries. Python ints are unbounded, so mask to 32 bits and convert back to a signed value at the end.

## invariant
a + b (mod 2^32) never changes across loop steps. Executable: the result equals the ordinary sum.

## approach
1. mask = 0xFFFFFFFF.
2. While b: a, b = (a ^ b) & mask, ((a & b) << 1) & mask.
3. Return a if a <= 0x7FFFFFFF else ~(a ^ mask).

At most 32 iterations.

## edge_cases
- Negative numbers.
- One operand 0.
- Opposite signs that cancel.

## related
- reverse-bits

## mistakes
- xor-no-carry: returning a ^ b, which adds without carrying.
- or-not-add: returning a | b.
- one-carry-pass: applying the carries in a single pass, so carries that create new carries are lost.

## hint_seeds
- L1: Adding two bits gives a sum bit and a carry bit. Which bit operations give each?
- L2: Add the smallest failing pair in binary by hand, column by column.
- L3: Check whether you handle carries, where carries go, and how negatives are kept within 32 bits.
- L4: Split addition into a carry-free sum (exclusive or) and the carries (and, moved one place left). Repeat with those two until no carries remain, keeping everything to 32 bits and converting back to a signed value at the end.

```python reference
class Solution:
    def getSum(self, a: int, b: int) -> int:
        mask = 0xFFFFFFFF
        while b & mask:
            a, b = (a ^ b) & mask, ((a & b) << 1) & mask
        a &= mask
        return a if a <= 0x7FFFFFFF else ~(a ^ mask)
```

```python brute
class Solution:
    def getSum(self, a: int, b: int) -> int:
        return sum([a, b])
```

```python generators
def gen_pair(rng, n):
    return {'a': rng.randint(-20, 20), 'b': rng.randint(-20, 20)}

def valid(inp):
    return -1000 <= inp['a'] <= 1000 and -1000 <= inp['b'] <= 1000
```

```json examples
[
  {"input": {"a": 1, "b": 2}, "output": 3},
  {"input": {"a": 2, "b": 3}, "output": 5},
  {"input": {"a": -1, "b": 1}, "output": 0}
]
```

```python bug
# xor-no-carry
class Solution:
    def getSum(self, a: int, b: int) -> int:
        return a ^ b
```

```python bug
# or-not-add
class Solution:
    def getSum(self, a: int, b: int) -> int:
        return a | b
```

```python bug
# one-carry-pass
class Solution:
    def getSum(self, a: int, b: int) -> int:
        return (a ^ b) ^ ((a & b) << 1)
```
