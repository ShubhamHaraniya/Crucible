---
slug: 3sum
title: 3Sum
pattern: Two Pointers
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: threeSum
  params: [{name: nums, type: 'List[int]'}]
  returns: 'List[List[int]]'
  compare: unordered_nested
mistake_tags: [duplicate-triplets, reuses-index, one-triplet-per-anchor]
mistake_families: [duplicates, reuse, incomplete-work]
complexity: {time: 'O(n²)', space: 'O(1) extra'}
---

## summary
Return every distinct triplet of values from the list that adds up to zero. The same triplet must not appear twice.

## constraints
- 3 ≤ nums.length ≤ 3000
- -10^5 ≤ nums[i] ≤ 10^5
- No duplicate triplets in the answer

## pattern
Two pointers on a sorted array. Fix one number, then find pairs for the rest with pointers moving in from both ends.

## key_insight
Sorting lets you skip equal values at every level, which is what removes duplicate triplets, and lets two pointers find all pairs in one sweep.

## invariant
For anchor i, the pointers satisfy i < lo < hi, and every value equal to one already used at the same level is skipped. Executable: the output holds no repeated triplet and every triplet sums to 0.

## approach
1. Sort.
2. For each i (skipping a value equal to the previous anchor), set lo = i + 1, hi = n - 1.
3. Move lo up when the sum is too small, hi down when too big; on a hit, record it and skip equal values on both sides.

Time O(n²), space O(1) besides the output.

## edge_cases
- All zeros: [0, 0, 0, 0] gives one triplet.
- No triplet at all.
- Many repeated values.

## mistakes
- duplicate-triplets: not skipping equal anchors or equal pointer values, so the same triplet is reported twice.
- reuses-index: starting a pointer at the anchor itself, so one element is used twice.
- one-triplet-per-anchor: stopping after the first hit for an anchor and missing the others.

## related
- two-sum
- container-with-most-water

## hint_seeds
- L1: Sort first. What does sorting give you for finding pairs and for avoiding repeats?
- L2: List every triplet of the smallest failing input by hand. Which one is missing or repeated in your answer?
- L3: Check where your pointers start and what happens to them right after a match.
- L4: Sort; for each anchor not equal to the previous one, sweep two pointers inward, and after each match skip equal values on both sides.

```python reference
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        nums = sorted(nums)
        out = []
        for i in range(len(nums) - 2):
            if i and nums[i] == nums[i - 1]:
                continue
            lo, hi = i + 1, len(nums) - 1
            while lo < hi:
                s = nums[i] + nums[lo] + nums[hi]
                if s < 0:
                    lo += 1
                elif s > 0:
                    hi -= 1
                else:
                    out.append([nums[i], nums[lo], nums[hi]])
                    lo += 1
                    while lo < hi and nums[lo] == nums[lo - 1]:
                        lo += 1
                    hi -= 1
        return out
```

```python brute
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        found = set()
        for a, b, c in itertools.combinations(nums, 3):
            if a + b + c == 0:
                found.add(tuple(sorted((a, b, c))))
        return [list(t) for t in found]
```

```python generators
def gen_small(rng, n):
    return {'nums': [rng.randint(-3, 3) for _ in range(rng.randint(3, n + 3))]}

def gen_wide(rng, n):
    return {'nums': [rng.randint(-10, 10) for _ in range(rng.randint(3, n + 3))]}

def valid(inp):
    nums = inp['nums']
    return isinstance(nums, list) and 3 <= len(nums) <= 3000
```

```json examples
[
  {"input": {"nums": [-1, 0, 1, 2, -1, -4]}, "output": [[-1, -1, 2], [-1, 0, 1]]},
  {"input": {"nums": [0, 1, 1]}, "output": []},
  {"input": {"nums": [0, 0, 0]}, "output": [[0, 0, 0]]}
]
```

```json edge
[
  {"input": {"nums": [0, 0, 0, 0]}, "output": [[0, 0, 0]]},
  {"input": {"nums": [-2, 0, 1, 1, 2]}, "output": [[-2, 0, 2], [-2, 1, 1]]}
]
```

```python bug
# duplicate-triplets
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        nums = sorted(nums)
        out = []
        for i in range(len(nums) - 2):
            lo, hi = i + 1, len(nums) - 1
            while lo < hi:
                s = nums[i] + nums[lo] + nums[hi]
                if s < 0:
                    lo += 1
                elif s > 0:
                    hi -= 1
                else:
                    out.append([nums[i], nums[lo], nums[hi]])
                    lo += 1
                    hi -= 1
        return out
```

```python bug
# reuses-index
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        nums = sorted(nums)
        out = []
        for i in range(len(nums) - 2):
            if i and nums[i] == nums[i - 1]:
                continue
            lo, hi = i, len(nums) - 1
            while lo < hi:
                s = nums[i] + nums[lo] + nums[hi]
                if s < 0:
                    lo += 1
                elif s > 0:
                    hi -= 1
                else:
                    out.append([nums[i], nums[lo], nums[hi]])
                    lo += 1
                    while lo < hi and nums[lo] == nums[lo - 1]:
                        lo += 1
                    hi -= 1
        return out
```

```python bug
# one-triplet-per-anchor
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        nums = sorted(nums)
        out = []
        for i in range(len(nums) - 2):
            if i and nums[i] == nums[i - 1]:
                continue
            lo, hi = i + 1, len(nums) - 1
            while lo < hi:
                s = nums[i] + nums[lo] + nums[hi]
                if s < 0:
                    lo += 1
                elif s > 0:
                    hi -= 1
                else:
                    out.append([nums[i], nums[lo], nums[hi]])
                    break
        return out
```
