---
slug: contains-duplicate
title: Contains Duplicate
pattern: Arrays & Hashing
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: containsDuplicate
  params: [{name: nums, type: 'List[int]'}]
  returns: bool
  compare: exact
mistake_tags: [adjacent-only-unsorted, early-return-in-loop, sorted-scan-skips-last]
mistake_families: [ordering, state-update, off-by-one]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given a list of integers, return True if any value appears at least twice, otherwise False.

## constraints
- 1 ≤ nums.length ≤ 10^5
- -10^9 ≤ nums[i] ≤ 10^9

## pattern
Arrays & hashing. A set answers "have I seen this before?" in constant time, so one pass decides it.

## key_insight
Duplicates can be anywhere, not just next to each other. Either remember every value seen so far, or sort first so equal values become neighbours.

## invariant
Before looking at nums[i], the set holds exactly nums[0..i-1], and none of them repeat. Executable: `len(seen) == i` at the top of each loop step.

## approach
1. Start with an empty set.
2. For each value, return True if it is already in the set; otherwise add it.
3. After the loop, return False.

Time O(n), space O(n). Sorting first gives O(n log n) time and O(1) extra space.

## edge_cases
- One element: False.
- The duplicate pair is the first and last element.
- Negative numbers and zero.

## mistakes
- adjacent-only-unsorted: comparing each value with its neighbour without sorting first. [1, 2, 1] has a duplicate that is never adjacent.
- early-return-in-loop: putting `return False` inside the loop, so only the first value is ever checked.
- sorted-scan-skips-last: after sorting, looping to len(nums) - 1 with the wrong bound and never comparing the last pair.

## related
- valid-anagram
- longest-consecutive-sequence

## hint_seeds
- L1: Equal values do not have to sit next to each other. What structure tells you instantly whether you have seen a value before?
- L2: Run your code on [1, 2, 1]. Which comparison should have returned True?
- L3: Your loop decides the answer before it has looked at every value.
- L4: Walk through the list once, keeping a set of values seen so far; a value already in the set means a duplicate.

```python reference
class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        seen = set()
        for x in nums:
            if x in seen:
                return True
            seen.add(x)
        return False
```

```python brute
class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                if nums[i] == nums[j]:
                    return True
        return False
```

```python generators
def gen_small_range(rng, n):
    return {'nums': [rng.randint(-3, 3) for _ in range(rng.randint(1, n + 1))]}

def gen_distinct(rng, n):
    return {'nums': rng.sample(range(-50, 50), rng.randint(1, min(n + 1, 100)))}

def gen_one_repeat(rng, n):
    nums = rng.sample(range(-1000, 1000), rng.randint(1, n + 1))
    nums.insert(rng.randint(0, len(nums)), rng.choice(nums))
    return {'nums': nums}

def valid(inp):
    nums = inp['nums']
    return isinstance(nums, list) and 1 <= len(nums) <= 100000 and all(
        isinstance(x, int) and -10**9 <= x <= 10**9 for x in nums)
```

```json examples
[
  {"input": {"nums": [1, 2, 3, 1]}, "output": true},
  {"input": {"nums": [1, 2, 3, 4]}, "output": false},
  {"input": {"nums": [1, 1, 1, 3, 3, 4, 3, 2, 4, 2]}, "output": true}
]
```

```json edge
[
  {"input": {"nums": [7]}, "output": false},
  {"input": {"nums": [1, 2, 1]}, "output": true},
  {"input": {"nums": [-1, 0, -1]}, "output": true}
]
```

```python bug
# adjacent-only-unsorted
class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        for i in range(1, len(nums)):
            if nums[i] == nums[i - 1]:
                return True
        return False
```

```python bug
# early-return-in-loop
class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        seen = set()
        for x in nums:
            if x in seen:
                return True
            seen.add(x)
            return False
        return False
```

```python bug
# sorted-scan-skips-last
class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        nums = sorted(nums)
        for i in range(1, len(nums) - 1):
            if nums[i] == nums[i - 1]:
                return True
        return False
```

```python invariants
def adjacent_only_unsorted(steps, inp, result):
    """A repeated value counts even when its copies are not next to each other."""
    nums = inp['nums']
    dup = len(set(nums)) < len(nums)
    adjacent = any(a == b for a, b in zip(nums, nums[1:]))
    return not (dup and not adjacent) or result is True

def sorted_scan_skips_last(steps, inp, result):
    """A duplicate made of the two largest values is still found."""
    s = sorted(inp['nums'])
    only_top = len(s) >= 2 and s[-1] == s[-2] and len(set(s[:-1])) == len(s) - 1
    return not only_top or result is True
```
