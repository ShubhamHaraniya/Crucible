---
slug: jump-game
title: Jump Game
pattern: Greedy
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: canJump
  params: [{name: nums, type: 'List[int]'}]
  returns: bool
  compare: exact
mistake_tags: [zero-anywhere, jumps-max-only, off-by-one-goal]
mistake_families: [wrong-model, greedy-choice, off-by-one]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
nums[i] is the maximum jump length from index i. Starting at index 0, return True if you can reach the last index.

## constraints
- 1 ≤ nums.length ≤ 10^4
- 0 ≤ nums[i] ≤ 10^5

## pattern
Greedy furthest reach.

## key_insight
Track the furthest index reachable so far. If you ever stand beyond it, you are stuck; otherwise extend it with i + nums[i].

## invariant
reach is the furthest index reachable using positions 0..i. Executable: matches a BFS over indices.

## approach
1. reach = 0.
2. For i, x in enumerate(nums): if i > reach return False; reach = max(reach, i + x).
3. Return True.

Time O(n).

## edge_cases
- One element (already there).
- A 0 that you can jump over.
- A 0 you must land on.

## related
- jump-game-ii

## mistakes
- zero-anywhere: returning False whenever the array contains a 0.
- jumps-max-only: always jumping the full distance, never shorter.
- off-by-one-goal: requiring the reach to go past the last index instead of reaching it.

## hint_seeds
- L1: You do not need to choose jumps. What single number summarises everywhere you could be?
- L2: Mark the reachable indices of the smallest failing input by hand.
- L3: Check what you do with zeros, which jump lengths you consider, and what "reaching the end" means.
- L4: Keep the furthest reachable index; fail if the loop passes it; otherwise update it with i + nums[i].

```python reference
class Solution:
    def canJump(self, nums: List[int]) -> bool:
        reach = 0
        for i, x in enumerate(nums):
            if i > reach:
                return False
            reach = max(reach, i + x)
        return True
```

```python brute
class Solution:
    def canJump(self, nums: List[int]) -> bool:
        seen, stack = {0}, [0]
        while stack:
            i = stack.pop()
            for j in range(i + 1, min(len(nums), i + nums[i] + 1)):
                if j not in seen:
                    seen.add(j); stack.append(j)
        return len(nums) - 1 in seen
```

```python generators
def gen_nums(rng, n):
    return {'nums': [rng.randint(0, 3) for _ in range(rng.randint(1, 8))]}

def valid(inp):
    return 1 <= len(inp['nums']) <= 10000 and all(x >= 0 for x in inp['nums'])
```

```json examples
[
  {"input": {"nums": [2, 3, 1, 1, 4]}, "output": true},
  {"input": {"nums": [3, 2, 1, 0, 4]}, "output": false}
]
```

```python bug
# zero-anywhere
class Solution:
    def canJump(self, nums: List[int]) -> bool:
        return 0 not in nums[:-1]
```

```python bug
# jumps-max-only
class Solution:
    def canJump(self, nums: List[int]) -> bool:
        i = 0
        for _ in range(len(nums)):
            if i >= len(nums) - 1:
                return True
            if nums[i] == 0:
                return False
            i += nums[i]
        return i >= len(nums) - 1
```

```python bug
# off-by-one-goal
class Solution:
    def canJump(self, nums: List[int]) -> bool:
        reach = 0
        for i, x in enumerate(nums):
            if i > reach:
                return False
            reach = max(reach, i + x)
        return reach > len(nums) - 1
```
