---
slug: insert-interval
title: Insert Interval
pattern: Intervals
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: insert
  params: [{name: intervals, type: 'List[List[int]]'}, {name: newInterval, type: 'List[int]'}]
  returns: 'List[List[int]]'
  compare: exact
mistake_tags: [no-merge, touching-not-merged, merges-one]
mistake_families: [incomplete-work, wrong-comparison, incomplete-work]
complexity: {time: 'O(n)', space: 'O(n) for the output'}
---

## summary
intervals is sorted and non-overlapping. Insert newInterval, merging wherever needed, and return the sorted, non-overlapping result.

## constraints
- 0 ≤ intervals.length ≤ 10^4
- intervals is sorted by start and non-overlapping
- 0 ≤ start ≤ end ≤ 10^5

## pattern
Interval sweep in three phases.

## key_insight
Everything that ends before the new interval starts goes first unchanged; everything that overlaps it is swallowed into it; everything after goes last unchanged.

## invariant
new always covers itself plus every interval merged so far. Executable: the result covers exactly the union of all input intervals and is sorted and disjoint.

## approach
1. Copy intervals with end < new.start.
2. While start <= new.end: new = [min starts, max ends].
3. Append new, then the rest.

Time O(n).

## edge_cases
- Empty intervals.
- newInterval covering everything.
- Touching endpoints ([1, 2] and [2, 3] merge).

## related
- merge-intervals

## mistakes
- no-merge: inserting the new interval in order without merging overlaps.
- touching-not-merged: treating intervals that only touch (end == start) as separate.
- merges-one: merging the new interval with at most one neighbour.

## hint_seeds
- L1: The list is already sorted. Which intervals can the new one possibly touch?
- L2: Draw the smallest failing case on a number line.
- L3: Check how many intervals you merge and whether touching endpoints merge.
- L4: Copy intervals ending before new starts; merge every interval with start <= new.end into it; append it and the rest.

```python reference
class Solution:
    def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:
        out, i, n = [], 0, len(intervals)
        s, e = newInterval
        while i < n and intervals[i][1] < s:
            out.append(intervals[i]); i += 1
        while i < n and intervals[i][0] <= e:
            s, e = min(s, intervals[i][0]), max(e, intervals[i][1]); i += 1
        out.append([s, e])
        return out + intervals[i:]
```

```python brute
class Solution:
    def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:
        points = sorted(intervals + [newInterval])
        out = []
        for s, e in points:
            if out and s <= out[-1][1]:
                out[-1][1] = max(out[-1][1], e)
            else:
                out.append([s, e])
        return out
```

```python generators
def _intervals(rng, k, hi=10):
    out = []
    for _ in range(k):
        a = rng.randint(0, hi)
        out.append([a, a + rng.randint(0, 4)])
    return out

def gen_case(rng, n):
    merged = []
    for s, e in sorted(_intervals(rng, rng.randint(0, 5))):
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return {'intervals': merged, 'newInterval': _intervals(rng, 1)[0]}

def valid(inp):
    iv = inp['intervals']
    return all(a <= b for a, b in iv) and all(iv[i][1] < iv[i + 1][0] for i in range(len(iv) - 1)) and inp['newInterval'][0] <= inp['newInterval'][1]
```

```json examples
[
  {"input": {"intervals": [[1, 3], [6, 9]], "newInterval": [2, 5]}, "output": [[1, 5], [6, 9]]},
  {"input": {"intervals": [[1, 2], [3, 5], [6, 7], [8, 10], [12, 16]], "newInterval": [4, 8]}, "output": [[1, 2], [3, 10], [12, 16]]}
]
```

```python bug
# no-merge
class Solution:
    def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:
        return sorted(intervals + [newInterval])
```

```python bug
# touching-not-merged
class Solution:
    def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:
        out, i, n = [], 0, len(intervals)
        s, e = newInterval
        while i < n and intervals[i][1] <= s and intervals[i][1] < e:
            out.append(intervals[i]); i += 1
        while i < n and intervals[i][0] < e:
            s, e = min(s, intervals[i][0]), max(e, intervals[i][1]); i += 1
        out.append([s, e])
        return out + intervals[i:]
```

```python bug
# merges-one
class Solution:
    def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:
        out, i, n = [], 0, len(intervals)
        s, e = newInterval
        while i < n and intervals[i][1] < s:
            out.append(intervals[i]); i += 1
        if i < n and intervals[i][0] <= e:
            s, e = min(s, intervals[i][0]), max(e, intervals[i][1]); i += 1
        out.append([s, e])
        return out + intervals[i:]
```
