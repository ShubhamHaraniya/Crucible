---
slug: maximum-subarray
title: Maximum Subarray
pattern: Greedy
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: maxSubArray
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [zero-floor, never-resets, total-sum]
mistake_families: [initial-value, state-update, wrong-model]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Return the largest sum of a non-empty contiguous subarray.

## constraints
- 1 ≤ nums.length ≤ 10^5
- -10^4 ≤ nums[i] ≤ 10^4

## pattern
Kadane's algorithm.

## key_insight
A running sum that has gone negative can only hurt what follows, so start fresh from the current number instead.

## invariant
cur is the best sum of a subarray ending at i; best is the best seen so far. Executable: matches checking every subarray.

## approach
1. cur = best = nums[0].
2. For x in nums[1:]: cur = max(x, cur + x); best = max(best, cur).

Time O(n).

## edge_cases
- All negative → the largest single number.
- One element.
- Best subarray in the middle.

## related
- maximum-product-subarray
- best-time-to-buy-and-sell-stock

## mistakes
- zero-floor: starting the best at 0, which is wrong when every number is negative.
- never-resets: never dropping a negative running sum.
- total-sum: returning the sum of the whole array.

## hint_seeds
- L1: When should a running sum be thrown away?
- L2: Find the best subarray of the smallest failing input by hand.
- L3: Check your starting values and when you restart the running sum.
- L4: Walk once, keeping the best sum of a run that ends at the current number: either extend the previous run or start over at this number. Track the largest such value, starting from the first element.

```python reference
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        cur = best = nums[0]
        for x in nums[1:]:
            cur = max(x, cur + x)
            best = max(best, cur)
        return best
```

```python brute
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        return max(sum(nums[i:j]) for i in range(len(nums)) for j in range(i + 1, len(nums) + 1))
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(-6, 6) for _ in range(rng.randint(1, 9))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 100000
```

```json examples
[
  {"input": {"nums": [-2, 1, -3, 4, -1, 2, 1, -5, 4]}, "output": 6},
  {"input": {"nums": [1]}, "output": 1},
  {"input": {"nums": [5, 4, -1, 7, 8]}, "output": 23}
]
```

```python bug
# zero-floor
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        cur = best = 0
        for x in nums:
            cur = max(0, cur + x)
            best = max(best, cur)
        return best
```

```python bug
# never-resets
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        cur = best = nums[0]
        for x in nums[1:]:
            cur = cur + x
            best = max(best, cur, x)
        return best
```

```python bug
# total-sum
class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        return sum(nums)
```
