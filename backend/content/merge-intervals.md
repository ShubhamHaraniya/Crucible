---
slug: merge-intervals
title: Merge Intervals
pattern: Intervals
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: merge
  params: [{name: intervals, type: 'List[List[int]]'}]
  returns: 'List[List[int]]'
  compare: exact
mistake_tags: [unsorted-input, end-overwritten, touching-not-merged]
mistake_families: [ordering, state-update, wrong-comparison]
complexity: {time: 'O(n log n)', space: 'O(n)'}
---

## summary
Merge all overlapping intervals and return the non-overlapping intervals that cover the same points.

## constraints
- 1 ≤ intervals.length ≤ 10^4
- 0 ≤ start ≤ end ≤ 10^4

## pattern
Sort, then sweep.

## key_insight
After sorting by start, an interval either overlaps the last merged one (start <= last end) and extends it, or starts a new one.

## invariant
out is sorted and disjoint and covers every interval seen so far. Executable: the result covers the same union and is disjoint.

## approach
1. Sort by start.
2. For each [s, e]: if out and s <= out[−1][1], set out[−1][1] = max(out[−1][1], e); else append.

Time O(n log n).

## edge_cases
- One interval inside another.
- Touching ([1, 4], [4, 5]).
- Unsorted input.

## related
- insert-interval
- non-overlapping-intervals

## mistakes
- unsorted-input: merging in input order without sorting first.
- end-overwritten: setting the merged end to the new interval's end, which shrinks it when the new one is contained.
- touching-not-merged: treating intervals that only touch as separate.

## hint_seeds
- L1: If the intervals were in order of start, which earlier interval could a new one overlap?
- L2: Draw the smallest failing input on a number line and merge by hand.
- L3: Check the order you process intervals in, the overlap test, and how you set the merged end.
- L4: Sort by start; extend the last merged interval to max(end) when start <= its end, otherwise start a new one.

```python reference
class Solution:
    def merge(self, intervals: List[List[int]]) -> List[List[int]]:
        out = []
        for s, e in sorted(intervals):
            if out and s <= out[-1][1]:
                out[-1][1] = max(out[-1][1], e)
            else:
                out.append([s, e])
        return out
```

```python brute
class Solution:
    def merge(self, intervals: List[List[int]]) -> List[List[int]]:
        groups = [list(iv) for iv in intervals]
        changed = True
        while changed:
            changed = False
            for i in range(len(groups)):
                for j in range(i + 1, len(groups)):
                    a, b = groups[i], groups[j]
                    if a[0] <= b[1] and b[0] <= a[1]:
                        groups[i] = [min(a[0], b[0]), max(a[1], b[1])]
                        groups.pop(j)
                        changed = True
                        break
                if changed:
                    break
        return sorted(groups)
```

```python generators
def _intervals(rng, k, hi=10):
    out = []
    for _ in range(k):
        a = rng.randint(0, hi)
        out.append([a, a + rng.randint(0, 4)])
    return out

def gen_case(rng, n):
    return {'intervals': _intervals(rng, rng.randint(1, 6))}

def valid(inp):
    return 1 <= len(inp['intervals']) <= 10000 and all(a <= b for a, b in inp['intervals'])
```

```json examples
[
  {"input": {"intervals": [[1, 3], [2, 6], [8, 10], [15, 18]]}, "output": [[1, 6], [8, 10], [15, 18]]},
  {"input": {"intervals": [[1, 4], [4, 5]]}, "output": [[1, 5]]}
]
```

```python bug
# unsorted-input
class Solution:
    def merge(self, intervals: List[List[int]]) -> List[List[int]]:
        out = []
        for s, e in intervals:
            if out and s <= out[-1][1] and s >= out[-1][0]:
                out[-1][1] = max(out[-1][1], e)
            else:
                out.append([s, e])
        return out
```

```python bug
# end-overwritten
class Solution:
    def merge(self, intervals: List[List[int]]) -> List[List[int]]:
        out = []
        for s, e in sorted(intervals):
            if out and s <= out[-1][1]:
                out[-1][1] = e
            else:
                out.append([s, e])
        return out
```

```python bug
# touching-not-merged
class Solution:
    def merge(self, intervals: List[List[int]]) -> List[List[int]]:
        out = []
        for s, e in sorted(intervals):
            if out and s < out[-1][1]:
                out[-1][1] = max(out[-1][1], e)
            else:
                out.append([s, e])
        return out
```
