---
slug: combination-sum
title: Combination Sum
pattern: Backtracking
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: combinationSum
  params: [{name: candidates, type: 'List[int]'}, {name: target, type: int}]
  returns: 'List[List[int]]'
  compare: unordered_nested
mistake_tags: [permutations-not-combinations, no-reuse, prunes-unsorted]
mistake_families: [duplicates, reuse, ordering]
complexity: {time: 'O(2^t) in the worst case', space: 'O(t/min) for the recursion'}
---

## summary
Given distinct positive candidates and a target, return every unique combination (numbers may repeat) that sums to the target.

## constraints
- 1 ≤ candidates.length ≤ 30
- 2 ≤ candidates[i] ≤ 40, all distinct
- 1 ≤ target ≤ 40

## pattern
Backtracking over a start index.

## key_insight
Passing the current index (not index + 1) lets a number be reused, and never looking back before it prevents reordered duplicates.

## invariant
Each partial combination is non-decreasing in candidate index and sums to at most target. Executable: every output sums to target and no two are the same multiset.

## approach
1. Sort candidates.
2. dfs(start, remain, path): if remain == 0 record; for i from start, stop when candidates[i] > remain, else recurse with (i, remain − c).

Exponential in the worst case.

## edge_cases
- No combination exists.
- Target equal to one candidate.
- One candidate used many times.

## related
- combination-sum-ii
- subsets

## mistakes
- permutations-not-combinations: restarting each level at index 0, so [2, 3] and [3, 2] are both reported.
- no-reuse: moving to the next index after using a number, so a number is never reused.
- prunes-unsorted: stopping the loop at the first candidate that is too big without sorting first.

## hint_seeds
- L1: How do you allow a number to be reused without producing the same combination in a different order?
- L2: List every combination of the smallest failing input by hand. Which one is missing or repeated?
- L3: Check the index you pass down and the condition that ends your loop.
- L4: Sort, then recurse from the current index (allowing reuse, never going back), and stop the loop once a candidate exceeds what remains.

```python reference
class Solution:
    def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:
        candidates = sorted(candidates)
        out = []
        def dfs(start, remain, path):
            if remain == 0:
                out.append(path[:])
                return
            for i in range(start, len(candidates)):
                if candidates[i] > remain:
                    break
                path.append(candidates[i])
                dfs(i, remain - candidates[i], path)
                path.pop()
        dfs(0, target, [])
        return out
```

```python brute
class Solution:
    def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:
        found = set()
        def go(remain, path):
            if remain == 0:
                found.add(tuple(sorted(path)))
                return
            for c in candidates:
                if c <= remain:
                    go(remain - c, path + [c])
        go(target, [])
        return [list(t) for t in found]
```

```python generators
def gen_small(rng, n):
    return {'candidates': rng.sample(range(1, 8), rng.randint(1, 4)), 'target': rng.randint(1, 10)}

def valid(inp):
    c = inp['candidates']
    return 1 <= len(c) <= 30 and len(set(c)) == len(c) and all(2 <= x or x == 1 for x in c) and 1 <= inp['target'] <= 40
```

```json examples
[
  {"input": {"candidates": [2, 3, 6, 7], "target": 7}, "output": [[2, 2, 3], [7]]},
  {"input": {"candidates": [2, 3, 5], "target": 8}, "output": [[2, 2, 2, 2], [2, 3, 3], [3, 5]]},
  {"input": {"candidates": [2], "target": 1}, "output": []}
]
```

```python bug
# permutations-not-combinations
class Solution:
    def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:
        out = []
        def dfs(remain, path):
            if remain == 0:
                out.append(path[:])
                return
            for c in candidates:
                if c <= remain:
                    path.append(c)
                    dfs(remain - c, path)
                    path.pop()
        dfs(target, [])
        return out
```

```python bug
# no-reuse
class Solution:
    def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:
        candidates = sorted(candidates)
        out = []
        def dfs(start, remain, path):
            if remain == 0:
                out.append(path[:])
                return
            for i in range(start, len(candidates)):
                if candidates[i] > remain:
                    break
                path.append(candidates[i])
                dfs(i + 1, remain - candidates[i], path)
                path.pop()
        dfs(0, target, [])
        return out
```

```python bug
# prunes-unsorted
class Solution:
    def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:
        out = []
        def dfs(start, remain, path):
            if remain == 0:
                out.append(path[:])
                return
            for i in range(start, len(candidates)):
                if candidates[i] > remain:
                    break
                path.append(candidates[i])
                dfs(i, remain - candidates[i], path)
                path.pop()
        dfs(0, target, [])
        return out
```
