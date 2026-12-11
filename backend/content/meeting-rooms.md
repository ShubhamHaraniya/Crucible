---
slug: meeting-rooms
title: Meeting Rooms
pattern: Intervals
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: canAttendMeetings
  params: [{name: intervals, type: 'List[List[int]]'}]
  returns: bool
  compare: exact
mistake_tags: [unsorted-check, touching-conflict, first-pair-only]
mistake_families: [ordering, wrong-comparison, partial-check]
complexity: {time: 'O(n log n)', space: 'O(1) besides sorting'}
---

## summary
Given meeting times [start, end], return True if one person could attend all of them.

## constraints
- 0 ≤ intervals.length ≤ 10^4
- 0 ≤ start < end ≤ 10^6

## pattern
Sort and compare neighbours.

## key_insight
After sorting by start, any clash shows up between two neighbours: a meeting starting before the previous one ends.

## invariant
After sorting, all meetings up to i are disjoint when every neighbour pair so far is. Executable: matches checking every pair.

## approach
1. Sort by start.
2. Return all(prev.end <= cur.start) for neighbours.

Time O(n log n).

## edge_cases
- No meetings.
- Back-to-back meetings ([0, 5], [5, 10]) are fine.
- Unsorted input.

## related
- meeting-rooms-ii
- merge-intervals

## mistakes
- unsorted-check: checking neighbours in input order without sorting.
- touching-conflict: treating a meeting that starts exactly when another ends as a clash.
- first-pair-only: only comparing the first two meetings.

## hint_seeds
- L1: If the meetings were in time order, which pairs would you need to check?
- L2: Sort the smallest failing input by hand and look for a clash.
- L3: Check whether you sort, how many pairs you compare, and whether end == start counts as a clash.
- L4: Sort by start and return True only if every meeting starts at or after the previous one ends.

```python reference
class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        iv = sorted(intervals)
        return all(iv[i - 1][1] <= iv[i][0] for i in range(1, len(iv)))
```

```python brute
class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        return not any(a[0] < b[1] and b[0] < a[1] for a, b in itertools.combinations(intervals, 2))
```

```python generators
def _intervals(rng, k, hi=10):
    out = []
    for _ in range(k):
        a = rng.randint(0, hi)
        out.append([a, a + rng.randint(1, 4)])
    return out

def gen_case(rng, n):
    return {'intervals': _intervals(rng, rng.randint(0, 5), 15)}

def valid(inp):
    return all(a < b for a, b in inp['intervals'])
```

```json examples
[
  {"input": {"intervals": [[0, 30], [5, 10], [15, 20]]}, "output": false},
  {"input": {"intervals": [[7, 10], [2, 4]]}, "output": true}
]
```

```python bug
# unsorted-check
class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        return all(intervals[i - 1][1] <= intervals[i][0] for i in range(1, len(intervals)))
```

```python bug
# touching-conflict
class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        iv = sorted(intervals)
        return all(iv[i - 1][1] < iv[i][0] for i in range(1, len(iv)))
```

```python bug
# first-pair-only
class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        iv = sorted(intervals)
        return len(iv) < 2 or iv[0][1] <= iv[1][0]
```
