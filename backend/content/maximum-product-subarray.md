---
slug: maximum-product-subarray
title: Maximum Product Subarray
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: maxProduct
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [max-only, zero-start, skips-first]
mistake_families: [arithmetic, initial-value, off-by-one]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Return the largest product of a non-empty contiguous subarray.

## constraints
- 1 ≤ nums.length ≤ 2·10^4
- -10 ≤ nums[i] ≤ 10
- Every subarray product fits in a 32-bit integer

## pattern
1-D DP tracking both extremes.

## key_insight
A negative number flips the largest product into the smallest and back, so keep both the max and min product ending at each position.

## invariant
hi and lo are the largest and smallest products of a subarray ending at i. Executable: matches checking every subarray.

## approach
1. hi = lo = best = nums[0].
2. For x in nums[1:]: candidates (x, hi·x, lo·x); hi = max, lo = min; best = max(best, hi).

Time O(n).

## edge_cases
- One negative number.
- Zeros splitting the array.
- An even number of negatives.

## related
- maximum-subarray

## mistakes
- max-only: tracking only the largest product, so two negatives never combine.
- zero-start: starting the answer at 0, which is wrong when every product is negative.
- skips-first: starting the loop at index 1 without counting nums[0] on its own.

## hint_seeds
- L1: A very negative product can become very positive. What extra value do you need to remember?
- L2: Find the best subarray of the smallest failing input by hand.
- L3: Check what you track besides the maximum, and your starting values.
- L4: Keep both the max and min product ending here (from x, hi·x, lo·x) and the best max seen, all starting at nums[0].

```python reference
class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        hi = lo = best = nums[0]
        for x in nums[1:]:
            cands = (x, hi * x, lo * x)
            hi, lo = max(cands), min(cands)
            best = max(best, hi)
        return best
```

```python brute
class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        best = nums[0]
        for i in range(len(nums)):
            p = 1
            for j in range(i, len(nums)):
                p *= nums[j]
                best = max(best, p)
        return best
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(-4, 4) for _ in range(rng.randint(1, 8))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 20000 and all(-10 <= x <= 10 for x in inp['nums'])
```

```json examples
[
  {"input": {"nums": [2, 3, -2, 4]}, "output": 6},
  {"input": {"nums": [-2, 0, -1]}, "output": 0}
]
```

```python bug
# max-only
class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        hi = best = nums[0]
        for x in nums[1:]:
            hi = max(x, hi * x)
            best = max(best, hi)
        return best
```

```python bug
# zero-start
class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        hi = lo = 1
        best = 0
        for x in nums:
            cands = (x, hi * x, lo * x)
            hi, lo = max(cands), min(cands)
            best = max(best, hi)
        return best
```

```python bug
# skips-first
class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        hi = lo = nums[0]
        best = float('-inf')
        for x in nums[1:]:
            cands = (x, hi * x, lo * x)
            hi, lo = max(cands), min(cands)
            best = max(best, hi)
        return best if best != float('-inf') else nums[0]
```
