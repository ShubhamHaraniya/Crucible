---
slug: find-minimum-in-rotated-sorted-array
title: Find Minimum in Rotated Sorted Array
pattern: Binary Search
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: findMin
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [compares-with-left, skips-mid, stops-early]
mistake_families: [wrong-comparison, off-by-one, off-by-one]
complexity: {time: 'O(log n)', space: 'O(1)'}
---

## summary
A sorted list of distinct numbers was rotated some number of times. Return its smallest value in O(log n).

## constraints
- 1 ≤ nums.length ≤ 5000
- All values are distinct
- nums is sorted ascending, then rotated 1 to n times
- Aim for O(log n)

## pattern
Binary search. Comparing the middle with the right end tells you which side holds the drop.

## key_insight
If nums[mid] > nums[hi], the minimum is to the right of mid. Otherwise mid itself may be the minimum, so keep it: hi = mid.

## invariant
The minimum is always inside nums[lo..hi]. Executable: min(nums) in nums[lo:hi + 1] at every step.

## approach
1. lo = 0, hi = n − 1.
2. While lo < hi: mid = (lo + hi) // 2; if nums[mid] > nums[hi], lo = mid + 1, else hi = mid.
3. Return nums[lo].

Time O(log n).

## edge_cases
- Not rotated at all.
- One or two elements.
- Rotated by n − 1.

## mistakes
- compares-with-left: comparing mid with nums[lo], which goes the wrong way when the list is not rotated.
- skips-mid: setting hi = mid − 1, which can jump past the minimum.
- stops-early: looping while lo < hi − 1 and returning nums[lo] without checking nums[hi].

## related
- search-in-rotated-sorted-array
- binary-search

## hint_seeds
- L1: Which end of the range can you compare the middle with to know where the drop is?
- L2: Follow lo, hi and mid on the smallest failing input. When does the minimum leave the range?
- L3: Check what your update does when mid itself is the minimum.
- L4: Compare nums[mid] with nums[hi]: if larger, search right of mid; otherwise keep mid as the new hi.

```python reference
class Solution:
    def findMin(self, nums: List[int]) -> int:
        lo, hi = 0, len(nums) - 1
        while lo < hi:
            mid = (lo + hi) // 2
            if nums[mid] > nums[hi]:
                lo = mid + 1
            else:
                hi = mid
        return nums[lo]
```

```python brute
class Solution:
    def findMin(self, nums: List[int]) -> int:
        return min(nums)
```

```python generators
def gen_rotated(rng, n):
    vals = sorted(rng.sample(range(-50, 50), rng.randint(1, min(n + 1, 30))))
    k = rng.randint(0, len(vals) - 1)
    return {'nums': vals[k:] + vals[:k]}

def gen_tiny(rng, n):
    vals = sorted(rng.sample(range(0, 9), rng.randint(1, 4)))
    k = rng.randint(0, len(vals) - 1)
    return {'nums': vals[k:] + vals[:k]}

def valid(inp):
    nums = inp['nums']
    if not (isinstance(nums, list) and 1 <= len(nums) <= 5000 and len(set(nums)) == len(nums)):
        return False
    drops = sum(1 for a, b in zip(nums, nums[1:]) if a > b)
    return drops == 0 or (drops == 1 and nums[-1] < nums[0])
```

```json examples
[
  {"input": {"nums": [3, 4, 5, 1, 2]}, "output": 1},
  {"input": {"nums": [4, 5, 6, 7, 0, 1, 2]}, "output": 0},
  {"input": {"nums": [11, 13, 15, 17]}, "output": 11}
]
```

```python bug
# compares-with-left
class Solution:
    def findMin(self, nums: List[int]) -> int:
        lo, hi = 0, len(nums) - 1
        while lo < hi:
            mid = (lo + hi) // 2
            if nums[mid] >= nums[lo]:
                lo = mid + 1
            else:
                hi = mid
        return nums[lo]
```

```python bug
# skips-mid
class Solution:
    def findMin(self, nums: List[int]) -> int:
        lo, hi = 0, len(nums) - 1
        while lo < hi:
            mid = (lo + hi) // 2
            if nums[mid] > nums[hi]:
                lo = mid + 1
            else:
                hi = mid - 1
        return nums[lo]
```

```python bug
# stops-early
class Solution:
    def findMin(self, nums: List[int]) -> int:
        lo, hi = 0, len(nums) - 1
        while lo < hi - 1:
            mid = (lo + hi) // 2
            if nums[mid] > nums[hi]:
                lo = mid
            else:
                hi = mid
        return nums[lo]
```
