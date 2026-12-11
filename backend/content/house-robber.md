---
slug: house-robber
title: House Robber
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: rob
  params: [{name: nums, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [alternate-houses, robs-adjacent, greedy-largest]
mistake_families: [wrong-model, wrong-model, greedy-choice]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Houses have money nums[i]; you may not rob two adjacent houses. Return the most you can rob.

## constraints
- 1 ≤ nums.length ≤ 100
- 0 ≤ nums[i] ≤ 400

## pattern
1-D DP (take or skip).

## key_insight
At each house you either skip it (keep the best so far) or rob it (best up to two houses back, plus this one).

## invariant
After house i, cur = best total using houses 0..i and prev = best using 0..i − 1. Executable: matches the best over all non-adjacent subsets.

## approach
1. prev, cur = 0, 0.
2. For x in nums: prev, cur = cur, max(cur, prev + x).
3. Return cur.

Time O(n), space O(1).

## edge_cases
- One house.
- Best plan skips two houses in a row.
- Zeros.

## related
- house-robber-ii
- climbing-stairs

## mistakes
- alternate-houses: taking the better of "all even houses" and "all odd houses".
- robs-adjacent: building dp[i] from dp[i − 1] + nums[i], which robs neighbours.
- greedy-largest: repeatedly robbing the richest house left and blocking its neighbours.

## hint_seeds
- L1: At each house you have two choices. What does each choice leave you with?
- L2: Find the best plan for the smallest failing input by hand. Which houses does it rob?
- L3: Check which earlier total you add the current house to.
- L4: best(i) = max(best(i − 1), best(i − 2) + nums[i]), kept in two variables.

```python reference
class Solution:
    def rob(self, nums: List[int]) -> int:
        prev, cur = 0, 0
        for x in nums:
            prev, cur = cur, max(cur, prev + x)
        return cur
```

```python brute
class Solution:
    def rob(self, nums: List[int]) -> int:
        best = 0
        n = len(nums)
        for mask in range(1 << n):
            if mask & (mask >> 1) == 0:
                best = max(best, sum(nums[i] for i in range(n) if mask >> i & 1))
        return best
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(0, 9) for _ in range(rng.randint(1, 9))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 100 and all(0 <= x <= 400 for x in inp['nums'])
```

```json examples
[
  {"input": {"nums": [1, 2, 3, 1]}, "output": 4},
  {"input": {"nums": [2, 7, 9, 3, 1]}, "output": 12}
]
```

```python bug
# alternate-houses
class Solution:
    def rob(self, nums: List[int]) -> int:
        return max(sum(nums[0::2]), sum(nums[1::2]))
```

```python bug
# robs-adjacent
class Solution:
    def rob(self, nums: List[int]) -> int:
        best = nums[0]
        dp = [0] * len(nums)
        dp[0] = nums[0]
        for i in range(1, len(nums)):
            dp[i] = max(dp[i - 1], dp[i - 1] + nums[i])
        return dp[-1]
```

```python bug
# greedy-largest
class Solution:
    def rob(self, nums: List[int]) -> int:
        free = set(range(len(nums)))
        total = 0
        while free:
            i = max(free, key=lambda k: nums[k])
            total += nums[i]
            free -= {i - 1, i, i + 1}
        return total
```
