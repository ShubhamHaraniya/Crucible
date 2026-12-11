---
slug: missing-number
title: Missing Number
pattern: Bit Manipulation
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: missingNumber
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [wrong-range-sum, misses-last, xor-values-only]
mistake_families: [off-by-one, off-by-one, arithmetic]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
nums holds n distinct numbers from 0..n. Return the one missing.

## constraints
- n == nums.length
- 1 ≤ n ≤ 10^4
- 0 ≤ nums[i] ≤ n, all distinct

## pattern
Arithmetic or XOR.

## key_insight
The numbers 0..n sum to n(n + 1)/2; subtracting the actual sum leaves the missing one. (XOR of all indices 0..n and all values works the same way.)

## invariant
expected − sum(nums) equals the one value absent. Executable: equals the single element of set(range(n + 1)) − set(nums).

## approach
1. n = len(nums).
2. Return n(n + 1)//2 − sum(nums).

Time O(n), space O(1).

## edge_cases
- Missing 0.
- Missing n.
- n = 1.

## related
- single-number
- first-missing-positive

## mistakes
- wrong-range-sum: using n(n − 1)/2 as the expected sum, the sum of 0..n − 1 instead of 0..n.
- misses-last: scanning the sorted array and never returning n when n itself is missing.
- xor-values-only: xoring only the values, without the indices 0..n.

## hint_seeds
- L1: You know exactly which numbers should be there. What quantity of the full set can you compare with the array?
- L2: Write out 0..n for the smallest failing input and find the gap.
- L3: Check the range your formula covers, and what happens when the missing number is n.
- L4: The full set 0 to n has a known total from the arithmetic-series formula; subtract the array's actual total and what remains is the missing value.

```python reference
class Solution:
    def missingNumber(self, nums: List[int]) -> int:
        n = len(nums)
        return n * (n + 1) // 2 - sum(nums)
```

```python brute
class Solution:
    def missingNumber(self, nums: List[int]) -> int:
        return (set(range(len(nums) + 1)) - set(nums)).pop()
```

```python generators
def gen_nums(rng, n):
    k = rng.randint(1, 8)
    vals = list(range(k + 1))
    vals.remove(rng.randint(0, k))
    rng.shuffle(vals)
    return {'nums': vals}

def valid(inp):
    v = inp['nums']
    return 1 <= len(v) <= 10000 and len(set(v)) == len(v) and all(0 <= x <= len(v) for x in v)
```

```json examples
[
  {"input": {"nums": [3, 0, 1]}, "output": 2},
  {"input": {"nums": [0, 1]}, "output": 2},
  {"input": {"nums": [9, 6, 4, 2, 3, 5, 7, 0, 1]}, "output": 8}
]
```

```python bug
# wrong-range-sum
class Solution:
    def missingNumber(self, nums: List[int]) -> int:
        n = len(nums)
        return abs(n * (n - 1) // 2 - sum(nums))
```

```python bug
# misses-last
class Solution:
    def missingNumber(self, nums: List[int]) -> int:
        for i, x in enumerate(sorted(nums)):
            if i != x:
                return i
        return 0
```

```python bug
# xor-values-only
class Solution:
    def missingNumber(self, nums: List[int]) -> int:
        out = 0
        for x in nums:
            out ^= x
        return out
```
