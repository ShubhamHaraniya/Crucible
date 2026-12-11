---
slug: longest-consecutive-sequence
title: Longest Consecutive Sequence
pattern: Arrays & Hashing
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: longestConsecutive
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [duplicates-break-run, off-by-one-length, assumes-sorted]
mistake_families: [duplicates, off-by-one, ordering]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given unsorted integers, return the length of the longest run of consecutive values (like 1, 2, 3, 4), in O(n) time.

## constraints
- 0 ≤ nums.length ≤ 10^5
- -10^9 ≤ nums[i] ≤ 10^9
- Aim for O(n) time

## pattern
Arrays & hashing. A set answers "is x + 1 present?" instantly, and only the smallest number of each run needs to start counting.

## key_insight
Start counting only at numbers whose predecessor is missing. Every run is then walked exactly once, which keeps the whole thing linear.

## invariant
A count starts only at x where x - 1 is not in the set, and each step checks x + 1. Executable: the answer equals the longest chain found by sorting the distinct values.

## approach
1. Put the numbers in a set.
2. For each x with x - 1 not in the set, walk x, x + 1, … while present and record the length.
3. Return the longest.

Time O(n), space O(n).

## edge_cases
- Empty list: 0.
- Duplicates inside a run: [1, 2, 2, 3] is a run of 3.
- Negative numbers and gaps.

## mistakes
- duplicates-break-run: after sorting, treating an equal neighbour as a break instead of skipping it.
- off-by-one-length: counting the steps between numbers instead of the numbers in the run.
- assumes-sorted: comparing neighbours in the original order without sorting or using a set.

## related
- contains-duplicate
- longest-increasing-subsequence

## hint_seeds
- L1: Which numbers can be the start of a run? A set can tell you in O(1).
- L2: Write the smallest failing input in sorted order. Which run should your code find, and what does it count?
- L3: Your counting treats some neighbours wrongly: duplicates, order, or the length itself.
- L4: Put the numbers in a set; from each number whose predecessor is missing, count upward while the next number exists.

```python reference
class Solution:
    def longestConsecutive(self, nums: List[int]) -> int:
        s = set(nums)
        best = 0
        for x in s:
            if x - 1 not in s:
                y = x
                while y + 1 in s:
                    y += 1
                best = max(best, y - x + 1)
        return best
```

```python brute
class Solution:
    def longestConsecutive(self, nums: List[int]) -> int:
        vals = sorted(set(nums))
        best = run = 0
        for i, v in enumerate(vals):
            run = run + 1 if i and v == vals[i - 1] + 1 else 1
            best = max(best, run)
        return best
```

```python generators
def gen_dense(rng, n):
    return {'nums': [rng.randint(0, 8) for _ in range(rng.randint(0, n + 1))]}

def gen_runs(rng, n):
    start = rng.randint(-10, 10)
    run = list(range(start, start + rng.randint(1, 6)))
    noise = [rng.randint(-20, 20) for _ in range(rng.randint(0, n))]
    nums = run + noise + rng.sample(run, min(len(run), rng.randint(0, 2)))
    rng.shuffle(nums)
    return {'nums': nums}

def valid(inp):
    nums = inp['nums']
    return isinstance(nums, list) and len(nums) <= 100000 and all(isinstance(x, int) for x in nums)
```

```json examples
[
  {"input": {"nums": [100, 4, 200, 1, 3, 2]}, "output": 4},
  {"input": {"nums": [0, 3, 7, 2, 5, 8, 4, 6, 0, 1]}, "output": 9}
]
```

```json edge
[
  {"input": {"nums": []}, "output": 0},
  {"input": {"nums": [1, 2, 2, 3]}, "output": 3}
]
```

```python bug
# duplicates-break-run
class Solution:
    def longestConsecutive(self, nums: List[int]) -> int:
        nums = sorted(nums)
        best = run = 0
        for i, v in enumerate(nums):
            run = run + 1 if i and v == nums[i - 1] + 1 else 1
            best = max(best, run)
        return best
```

```python bug
# off-by-one-length
class Solution:
    def longestConsecutive(self, nums: List[int]) -> int:
        s = set(nums)
        best = 0
        for x in s:
            if x - 1 not in s:
                y = x
                while y + 1 in s:
                    y += 1
                best = max(best, y - x)
        return best
```

```python bug
# assumes-sorted
class Solution:
    def longestConsecutive(self, nums: List[int]) -> int:
        best = run = 0
        for i, v in enumerate(nums):
            run = run + 1 if i and v == nums[i - 1] + 1 else 1
            best = max(best, run)
        return best
```
