---
slug: meeting-rooms-ii
title: Meeting Rooms II
pattern: Intervals
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: minMeetingRooms
  params: [{name: intervals, type: 'List[List[int]]'}]
  returns: int
  compare: exact
mistake_tags: [neighbour-overlap-only, touching-needs-room, counts-clashes]
mistake_families: [partial-check, wrong-comparison, wrong-model]
complexity: {time: 'O(n log n)', space: 'O(n)'}
---

## summary
Given meeting times [start, end], return the minimum number of rooms needed.

## constraints
- 1 ≤ intervals.length ≤ 10^4
- 0 ≤ start < end ≤ 10^6

## pattern
Sweep with a min-heap of end times.

## key_insight
Process meetings by start time; a room is free if the earliest-ending meeting has ended. The heap size is the number of rooms in use.

## invariant
The heap holds the end times of meetings still running at the current start. Executable: equals the maximum number of meetings overlapping at any moment.

## approach
1. Sort by start.
2. For each: if heap and heap[0] <= start, pop; push end.
3. Return len(heap).

Time O(n log n).

## edge_cases
- Back-to-back meetings share a room.
- All meetings at once.
- Nested meetings.

## related
- meeting-rooms
- car-pooling

## mistakes
- neighbour-overlap-only: only checking whether each meeting clashes with the one before it.
- touching-needs-room: needing a new room when a meeting starts exactly as another ends.
- counts-clashes: returning 1 + the number of clashing pairs.

## hint_seeds
- L1: At any moment, how many meetings are running? What is the largest that number gets?
- L2: Draw the smallest failing input on a timeline and count rooms at each moment.
- L3: Check what you compare against, and whether a meeting ending at time t frees a room for one starting at t.
- L4: Sort by start; keep a min-heap of end times, reuse the earliest room if it ended by this start, and return the heap size.

```python reference
class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        ends = []
        for s, e in sorted(intervals):
            if ends and ends[0] <= s:
                heappop(ends)
            heappush(ends, e)
        return len(ends)
```

```python brute
class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        if not intervals:
            return 0
        return max(sum(s <= t < e for s, e in intervals) for t in range(min(s for s, _ in intervals), max(e for _, e in intervals)))
```

```python generators
def _intervals(rng, k, hi=10):
    out = []
    for _ in range(k):
        a = rng.randint(0, hi)
        out.append([a, a + rng.randint(1, 4)])
    return out

def gen_case(rng, n):
    return {'intervals': _intervals(rng, rng.randint(1, 6))}

def valid(inp):
    return 1 <= len(inp['intervals']) <= 10000 and all(a < b for a, b in inp['intervals'])
```

```json examples
[
  {"input": {"intervals": [[0, 30], [5, 10], [15, 20]]}, "output": 2},
  {"input": {"intervals": [[7, 10], [2, 4]]}, "output": 1}
]
```

```python bug
# neighbour-overlap-only
class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        iv = sorted(intervals)
        return 1 + any(iv[i - 1][1] > iv[i][0] for i in range(1, len(iv)))
```

```python bug
# touching-needs-room
class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        ends = []
        for s, e in sorted(intervals):
            if ends and ends[0] < s:
                heappop(ends)
            heappush(ends, e)
        return len(ends)
```

```python bug
# counts-clashes
class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        return 1 + sum(a[0] < b[1] and b[0] < a[1] for a, b in itertools.combinations(intervals, 2))
```
