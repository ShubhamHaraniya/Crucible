---
slug: longest-increasing-subsequence
title: Longest Increasing Subsequence
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: lengthOfLIS
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [adjacent-run, non-strict, counts-distinct]
mistake_families: [wrong-model, wrong-comparison, duplicates]
complexity: {time: 'O(n log n)', space: 'O(n)'}
---

## summary
Return the length of the longest strictly increasing subsequence (elements in order, not necessarily adjacent).

## constraints
- 1 ≤ nums.length ≤ 2500
- -10^4 ≤ nums[i] ≤ 10^4
- Aim for O(n log n)

## pattern
1-D DP, or patience sorting with binary search.

## key_insight
tails[k] is the smallest possible last value of an increasing subsequence of length k + 1. Each number either extends the longest or improves one tail.

## invariant
tails is strictly increasing and len(tails) is the LIS length so far. Executable: matches the O(n²) DP.

## approach
1. For x in nums: i = bisect_left(tails, x); replace tails[i] or append.
2. Return len(tails).

Time O(n log n).

## edge_cases
- Duplicates ([7, 7, 7] → 1).
- Strictly decreasing.
- The LIS skips over elements.

## related
- longest-common-subsequence

## mistakes
- adjacent-run: measuring the longest run of adjacent increases (a subarray, not a subsequence).
- non-strict: allowing equal values, so the sequence is non-decreasing.
- counts-distinct: returning the number of distinct values.

## hint_seeds
- L1: A subsequence may skip elements. For each position, what is the longest increasing subsequence that ends there?
- L2: Find the longest increasing subsequence of the smallest failing input by hand.
- L3: Check whether you skip elements and whether equal values are allowed.
- L4: Keep tails[k] = smallest end of an increasing subsequence of length k + 1; for each x, bisect_left to replace or append; return len(tails).

```python reference
class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        tails = []
        for x in nums:
            i = bisect.bisect_left(tails, x)
            if i == len(tails):
                tails.append(x)
            else:
                tails[i] = x
        return len(tails)
```

```python brute
class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        dp = [1] * len(nums)
        for i in range(len(nums)):
            for j in range(i):
                if nums[j] < nums[i]:
                    dp[i] = max(dp[i], dp[j] + 1)
        return max(dp)
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(0, 6) for _ in range(rng.randint(1, 9))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 2500
```

```json examples
[
  {"input": {"nums": [10, 9, 2, 5, 3, 7, 101, 18]}, "output": 4},
  {"input": {"nums": [0, 1, 0, 3, 2, 3]}, "output": 4},
  {"input": {"nums": [7, 7, 7, 7]}, "output": 1}
]
```

```python bug
# adjacent-run
class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        best = run = 1
        for a, b in zip(nums, nums[1:]):
            run = run + 1 if b > a else 1
            best = max(best, run)
        return best
```

```python bug
# non-strict
class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        tails = []
        for x in nums:
            i = bisect.bisect_right(tails, x)
            if i == len(tails):
                tails.append(x)
            else:
                tails[i] = x
        return len(tails)
```

```python bug
# counts-distinct
class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        return len(set(nums))
```
