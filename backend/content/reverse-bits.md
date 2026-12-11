---
slug: reverse-bits
title: Reverse Bits
pattern: Bit Manipulation
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: reverseBits
  params: [{name: n, type: int}]
  returns: int
  compare: exact
mistake_tags: [no-padding, thirty-one-steps, reverses-bytes]
mistake_families: [encoding, off-by-one, wrong-model]
complexity: {time: 'O(32)', space: 'O(1)'}
---

## summary
Reverse the bits of a 32-bit unsigned integer and return the result.

## constraints
- 0 ≤ n < 2^32 (a 32-bit unsigned integer)

## pattern
Bit-by-bit construction.

## key_insight
Take bits off the low end of n and push them onto the low end of the result, exactly 32 times, so leading zeros count too.

## invariant
After k steps, the low k bits of n (reversed) form the result. Executable: equals int(f"{n:032b}"[::-1], 2).

## approach
1. out = 0.
2. Repeat 32 times: out = (out << 1) | (n & 1); n >>= 1.

Time O(32).

## edge_cases
- n = 0.
- n = 1 → 2^31.
- Numbers with leading zeros.

## related
- number-of-1-bits

## mistakes
- no-padding: reversing bin(n) without padding to 32 bits, so leading zeros are lost.
- thirty-one-steps: looping 31 times instead of 32.
- reverses-bytes: reversing the order of the four bytes instead of the 32 bits.

## hint_seeds
- L1: The input always has exactly 32 bits, including leading zeros. Does your method keep them?
- L2: Write the smallest failing n as 32 bits and reverse it by hand.
- L3: Check how many bits you process and whether leading zeros are included.
- L4: Repeat exactly thirty-two times: shift the result left, copy the lowest bit of the input into it, then drop that bit from the input.

```python reference
class Solution:
    def reverseBits(self, n: int) -> int:
        out = 0
        for _ in range(32):
            out = (out << 1) | (n & 1)
            n >>= 1
        return out
```

```python brute
class Solution:
    def reverseBits(self, n: int) -> int:
        return int(format(n, '032b')[::-1], 2)
```

```python generators
def gen_n(rng, n):
    return {'n': rng.randint(0, 2 ** rng.randint(1, 32) - 1)}

def valid(inp):
    return 0 <= inp['n'] < 2 ** 32
```

```json examples
[
  {"input": {"n": 43261596}, "output": 964176192},
  {"input": {"n": 4294967293}, "output": 3221225471}
]
```

```python bug
# no-padding
class Solution:
    def reverseBits(self, n: int) -> int:
        return int(bin(n)[2:][::-1], 2)
```

```python bug
# thirty-one-steps
class Solution:
    def reverseBits(self, n: int) -> int:
        out = 0
        for _ in range(31):
            out = (out << 1) | (n & 1)
            n >>= 1
        return out
```

```python bug
# reverses-bytes
class Solution:
    def reverseBits(self, n: int) -> int:
        return int.from_bytes(n.to_bytes(4, 'big')[::-1], 'big')
```
