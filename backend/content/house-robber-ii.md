---
slug: house-robber-ii
title: House Robber II
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: rob
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [ignores-circle, drops-both-ends, single-house-zero]
mistake_families: [edge-input, wrong-model, edge-input]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Same as House Robber, but the houses form a circle: the first and last house are neighbours.

## constraints
- 1 ≤ nums.length ≤ 100
- 0 ≤ nums[i] ≤ 1000

## pattern
1-D DP, run twice.

## key_insight
The first and last house cannot both be robbed, so the answer is the better of robbing houses 0..n−2 and houses 1..n−1 (as straight lines).

## invariant
Each run is a valid straight-line robbery that never contains both ends. Executable: matches the best non-adjacent subset on the circle.

## approach
1. If n == 1 return nums[0].
2. Return max(line(nums[:-1]), line(nums[1:])) using the House Robber DP.

Time O(n).

## edge_cases
- One house.
- Two houses.
- The best line plan uses both ends.

## related
- house-robber

## mistakes
- ignores-circle: solving the straight-line version, which may rob both the first and last house.
- drops-both-ends: always excluding both the first and the last house.
- single-house-zero: returning 0 for a single house.

## hint_seeds
- L1: The only new rule is that the ends touch. How can you split the problem so that rule can never be broken?
- L2: Find the best plan for the smallest failing circle by hand. Does it use the first house, the last, or neither?
- L3: Check which ranges you solve and what you return for one house.
- L4: Return nums[0] for one house; otherwise the max of straight-line House Robber on nums[:-1] and on nums[1:].

```python reference
class Solution:
    def rob(self, nums: List[int]) -> int:
        def line(arr):
            prev, cur = 0, 0
            for x in arr:
                prev, cur = cur, max(cur, prev + x)
            return cur
        if len(nums) == 1:
            return nums[0]
        return max(line(nums[:-1]), line(nums[1:]))
```

```python brute
class Solution:
    def rob(self, nums: List[int]) -> int:
        n, best = len(nums), 0
        for mask in range(1 << n):
            picks = [i for i in range(n) if mask >> i & 1]
            if all((i + 1) % n not in picks for i in picks) or n == 1:
                best = max(best, sum(nums[i] for i in picks))
        return best
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(0, 9) for _ in range(rng.randint(1, 9))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 100 and all(0 <= x <= 1000 for x in inp['nums'])
```

```json examples
[
  {"input": {"nums": [2, 3, 2]}, "output": 3},
  {"input": {"nums": [1, 2, 3, 1]}, "output": 4},
  {"input": {"nums": [1, 2, 3]}, "output": 3}
]
```

```python bug
# ignores-circle
class Solution:
    def rob(self, nums: List[int]) -> int:
        prev, cur = 0, 0
        for x in nums:
            prev, cur = cur, max(cur, prev + x)
        return cur
```

```python bug
# drops-both-ends
class Solution:
    def rob(self, nums: List[int]) -> int:
        if len(nums) <= 2:
            return max(nums)
        prev, cur = 0, 0
        for x in nums[1:-1]:
            prev, cur = cur, max(cur, prev + x)
        return cur
```

```python bug
# single-house-zero
class Solution:
    def rob(self, nums: List[int]) -> int:
        def line(arr):
            prev, cur = 0, 0
            for x in arr:
                prev, cur = cur, max(cur, prev + x)
            return cur
        return max(line(nums[:-1]), line(nums[1:]))
```
