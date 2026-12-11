---
slug: two-sum
title: Two Sum
pattern: Arrays & Hashing
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: twoSum
  params: [{name: nums, type: 'List[int]'}, {name: target, type: int}]
  returns: List[int]
  compare: unordered
mistake_tags: [same-index-twice, returns-values, sorted-loses-indices]
mistake_families: [reuse, wrong-output, ordering]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given a list of integers and a target, return the indices of the two different positions whose values add up to the target. Exactly one such pair exists.

## constraints
- 2 ≤ nums.length ≤ 10^4
- -10^9 ≤ nums[i], target ≤ 10^9
- Exactly one valid pair exists

## pattern
Arrays & hashing. For each value, the partner it needs is fixed (target minus the value), so a map from value to index finds that partner in one lookup.

## key_insight
Look the partner up before storing the current value. That way an element can never pair with itself.

## invariant
When index i is processed, the map holds every earlier value with its index, and never index i itself. Executable: `i not in seen.values()` before the lookup.

## approach
1. Keep a map from value to the index where it appeared.
2. For each index i, compute need = target - nums[i]; if need is in the map, return [map[need], i].
3. Otherwise store nums[i] -> i and continue.

Time O(n), space O(n).

## edge_cases
- The pair uses two equal values, such as [3, 3] with target 6.
- A value equal to half the target appears only once and must not pair with itself.
- Negative numbers and a negative target.

## mistakes
- same-index-twice: storing the current value before checking for its partner, so [3, 2, 4] with target 6 returns [0, 0].
- returns-values: returning the two numbers instead of their positions.
- sorted-loses-indices: sorting so two pointers can be used, then returning positions in the sorted list.

## related
- two-sum-ii-input-array-is-sorted
- 3sum

## hint_seeds
- L1: For each number, the partner it needs is fully determined. How can you find a partner you have already passed in constant time?
- L2: Try nums = [3, 2, 4] with target 6. Which index does your code pair with index 0?
- L3: The order of "check" and "store" decides whether an element can pair with itself.
- L4: For each index, look up target minus the value in a map of earlier values; only after that, add the current value and its index.

```python reference
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, x in enumerate(nums):
            need = target - x
            if need in seen:
                return [seen[need], i]
            seen[x] = i
        return []
```

```python brute
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                if nums[i] + nums[j] == target:
                    return [i, j]
        return []
```

```python generators
def _plant(rng, nums):
    i, j = rng.sample(range(len(nums)), 2)
    return {'nums': nums, 'target': nums[i] + nums[j]}

def gen_small(rng, n):
    return _plant(rng, [rng.randint(-5, 5) for _ in range(rng.randint(2, n + 2))])

def gen_wide(rng, n):
    return _plant(rng, [rng.randint(-1000, 1000) for _ in range(rng.randint(2, n + 2))])

def gen_halves(rng, n):
    half = rng.randint(-10, 10)
    nums = [rng.randint(-30, 30) for _ in range(rng.randint(1, n + 1))]
    nums.insert(rng.randint(0, len(nums)), half)
    return {'nums': nums, 'target': 2 * half if rng.random() < 0.5 else half + nums[0]}

def valid(inp):
    nums, target = inp['nums'], inp['target']
    if not (isinstance(nums, list) and 2 <= len(nums) <= 10000 and isinstance(target, int)):
        return False
    pairs = sum(1 for i in range(len(nums)) for j in range(i + 1, len(nums)) if nums[i] + nums[j] == target)
    return pairs == 1
```

```json examples
[
  {"input": {"nums": [2, 7, 11, 15], "target": 9}, "output": [0, 1]},
  {"input": {"nums": [3, 2, 4], "target": 6}, "output": [1, 2]},
  {"input": {"nums": [3, 3], "target": 6}, "output": [0, 1]}
]
```

```json edge
[
  {"input": {"nums": [-3, 4, 3, 90], "target": 0}, "output": [0, 2]},
  {"input": {"nums": [1, 5, 2], "target": 3}, "output": [0, 2]}
]
```

```python bug
# same-index-twice
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, x in enumerate(nums):
            seen[x] = i
            if target - x in seen:
                return [seen[target - x], i]
        return []
```

```python bug
# returns-values
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = set()
        for x in nums:
            if target - x in seen:
                return [target - x, x]
            seen.add(x)
        return []
```

```python bug
# sorted-loses-indices
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        nums = sorted(nums)
        lo, hi = 0, len(nums) - 1
        while lo < hi:
            total = nums[lo] + nums[hi]
            if total == target:
                return [lo, hi]
            if total < target:
                lo += 1
            else:
                hi -= 1
        return []
```

```python invariants
def same_index_twice(steps, inp, result):
    """The two answers are two different positions."""
    return not isinstance(result, list) or len(result) != 2 or result[0] != result[1]

def returns_values(steps, inp, result):
    """The answer holds positions in the list, not the numbers themselves."""
    n = len(inp['nums'])
    return isinstance(result, list) and all(isinstance(i, int) and 0 <= i < n for i in result)

def sorted_loses_indices(steps, inp, result):
    """The numbers at the returned positions of the ORIGINAL list add up to the target."""
    nums = inp['nums']
    return len(result) == 2 and nums[result[0]] + nums[result[1]] == inp['target']
```
