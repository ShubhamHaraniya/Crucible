---
slug: search-in-rotated-sorted-array
title: Search in Rotated Sorted Array
pattern: Binary Search
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: search
  params: [{name: nums, type: 'List[int]'}, {name: target, type: int}]
  returns: int
  compare: exact
mistake_tags: [strict-half-check, boundary-excludes-end, ignores-rotation]
mistake_families: [wrong-comparison, wrong-comparison, wrong-model]
complexity: {time: 'O(log n)', space: 'O(1)'}
---

## summary
A sorted list of distinct numbers was rotated. Return the index of target, or −1, in O(log n).

## constraints
- 1 ≤ nums.length ≤ 5000
- All values are distinct
- nums is sorted ascending, possibly rotated
- Aim for O(log n)

## pattern
Binary search. At every step, at least one half of the range is in sorted order, and you can test whether target lies inside it.

## key_insight
Find the sorted half by comparing nums[lo] with nums[mid]. If target is within that half's range, search there; otherwise search the other half.

## invariant
If target is in nums, its index stays inside [lo, hi]. Executable: target not in nums or lo <= nums.index(target) <= hi.

## approach
1. While lo ≤ hi: if nums[mid] == target return mid.
2. If nums[lo] ≤ nums[mid] (left half sorted): go left when nums[lo] ≤ target < nums[mid], else right.
3. Otherwise (right half sorted): go right when nums[mid] < target ≤ nums[hi], else left.

Time O(log n).

## edge_cases
- One element.
- Target at either end.
- lo == mid, which makes the left half one element long.

## mistakes
- strict-half-check: using nums[lo] < nums[mid], which misjudges the sorted half when lo == mid.
- boundary-excludes-end: writing target < nums[hi] instead of ≤, so the last element is never found.
- ignores-rotation: plain binary search, which only works when the list is not rotated.

## related
- find-minimum-in-rotated-sorted-array
- binary-search

## hint_seeds
- L1: In a rotated sorted list, at least one half around mid is sorted. How can you tell which?
- L2: Follow lo, mid and hi on the smallest failing input. Where does target leave the range?
- L3: One of your comparisons is strict where it must include equality, or ignores the rotation.
- L4: At each step one half around the middle is in sorted order. Work out which half that is, test whether the target lies inside its range, and keep searching only the half that can contain it.

```python reference
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        lo, hi = 0, len(nums) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                return mid
            if nums[lo] <= nums[mid]:
                if nums[lo] <= target < nums[mid]:
                    hi = mid - 1
                else:
                    lo = mid + 1
            else:
                if nums[mid] < target <= nums[hi]:
                    lo = mid + 1
                else:
                    hi = mid - 1
        return -1
```

```python brute
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        return nums.index(target) if target in nums else -1
```

```python generators
def gen_rotated(rng, n):
    vals = sorted(rng.sample(range(-30, 30), rng.randint(1, min(n + 1, 25))))
    k = rng.randint(0, len(vals) - 1)
    nums = vals[k:] + vals[:k]
    target = rng.choice(nums) if rng.random() < 0.7 else rng.randint(-31, 31)
    return {'nums': nums, 'target': target}

def gen_tiny(rng, n):
    vals = sorted(rng.sample(range(0, 6), rng.randint(1, 3)))
    k = rng.randint(0, len(vals) - 1)
    return {'nums': vals[k:] + vals[:k], 'target': rng.randint(-1, 6)}

def valid(inp):
    nums = inp['nums']
    if not (isinstance(nums, list) and 1 <= len(nums) <= 5000 and len(set(nums)) == len(nums)):
        return False
    drops = sum(1 for a, b in zip(nums, nums[1:]) if a > b)
    return drops == 0 or (drops == 1 and nums[-1] < nums[0])
```

```json examples
[
  {"input": {"nums": [4, 5, 6, 7, 0, 1, 2], "target": 0}, "output": 4},
  {"input": {"nums": [4, 5, 6, 7, 0, 1, 2], "target": 3}, "output": -1},
  {"input": {"nums": [1], "target": 0}, "output": -1}
]
```

```python bug
# strict-half-check
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        lo, hi = 0, len(nums) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                return mid
            if nums[lo] < nums[mid]:
                if nums[lo] <= target < nums[mid]:
                    hi = mid - 1
                else:
                    lo = mid + 1
            else:
                if nums[mid] < target <= nums[hi]:
                    lo = mid + 1
                else:
                    hi = mid - 1
        return -1
```

```python bug
# boundary-excludes-end
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        lo, hi = 0, len(nums) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                return mid
            if nums[lo] <= nums[mid]:
                if nums[lo] <= target < nums[mid]:
                    hi = mid - 1
                else:
                    lo = mid + 1
            else:
                if nums[mid] < target < nums[hi]:
                    lo = mid + 1
                else:
                    hi = mid - 1
        return -1
```

```python bug
# ignores-rotation
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        lo, hi = 0, len(nums) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                return mid
            if nums[mid] < target:
                lo = mid + 1
            else:
                hi = mid - 1
        return -1
```
