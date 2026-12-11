---
slug: non-overlapping-intervals
title: Non-overlapping Intervals
pattern: Intervals
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: eraseOverlapIntervals
  params: [{name: intervals, type: 'List[List[int]]'}]
  returns: int
  compare: exact
mistake_tags: [keeps-earliest-start, touching-counts, compares-neighbours]
mistake_families: [greedy-choice, wrong-comparison, partial-check]
complexity: {time: 'O(n log n)', space: 'O(1) besides sorting'}
---

## summary
Return the minimum number of intervals to remove so the rest do not overlap (touching endpoints are fine).

## constraints
- 1 ≤ intervals.length ≤ 10^5
- -5·10^4 ≤ start < end ≤ 5·10^4

## pattern
Greedy by earliest end.

## key_insight
Keeping the interval that ends earliest leaves the most room for the rest, so sort by end and keep every interval that starts at or after the last kept end.

## invariant
end is the end of the last kept interval, and kept intervals are disjoint. Executable: matches trying every subset.

## approach
1. Sort by end.
2. end = −inf; for [s, e]: if s >= end keep it (end = e), else removed += 1.

Time O(n log n).

## edge_cases
- One long interval covering many short ones.
- Touching intervals (none removed).
- Duplicates.

## related
- merge-intervals
- meeting-rooms

## mistakes
- keeps-earliest-start: sorting by start and always keeping the earlier interval, even when it ends later.
- touching-counts: treating intervals that only touch as overlapping.
- compares-neighbours: comparing each interval only with the previous one in the list, not with the last one kept.

## hint_seeds
- L1: If two intervals clash, which one is better to keep for the future?
- L2: Find the best set to keep for the smallest failing input by hand.
- L3: Check how you sort, what you compare each interval with, and whether touching counts as overlap.
- L4: Sort by end; keep an interval when its start >= the last kept end, otherwise count it as removed.

```python reference
class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        end, removed = float('-inf'), 0
        for s, e in sorted(intervals, key=lambda iv: iv[1]):
            if s >= end:
                end = e
            else:
                removed += 1
        return removed
```

```python brute
class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        n = len(intervals)
        for keep in range(n, 0, -1):
            for combo in itertools.combinations(sorted(intervals), keep):
                if all(combo[i][1] <= combo[i + 1][0] for i in range(keep - 1)):
                    return n - keep
        return n
```

```python generators
def _intervals(rng, k, hi=10):
    out = []
    for _ in range(k):
        a = rng.randint(0, hi)
        out.append([a, a + rng.randint(1, 4)])
    return out

def gen_case(rng, n):
    return {'intervals': _intervals(rng, rng.randint(1, 7))}

def valid(inp):
    return 1 <= len(inp['intervals']) <= 100000 and all(a < b for a, b in inp['intervals'])
```

```json examples
[
  {"input": {"intervals": [[1, 2], [2, 3], [3, 4], [1, 3]]}, "output": 1},
  {"input": {"intervals": [[1, 2], [1, 2], [1, 2]]}, "output": 2},
  {"input": {"intervals": [[1, 2], [2, 3]]}, "output": 0}
]
```

```python bug
# keeps-earliest-start
class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        end, removed = float('-inf'), 0
        for s, e in sorted(intervals):
            if s >= end:
                end = e
            else:
                removed += 1
        return removed
```

```python bug
# touching-counts
class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        end, removed = float('-inf'), 0
        for s, e in sorted(intervals, key=lambda iv: iv[1]):
            if s > end:
                end = e
            else:
                removed += 1
        return removed
```

```python bug
# compares-neighbours
class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        iv = sorted(intervals, key=lambda x: x[1])
        return sum(iv[i][0] < iv[i - 1][1] for i in range(1, len(iv)))
```
