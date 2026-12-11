---
slug: find-median-from-data-stream
title: Find Median from Data Stream
pattern: Heap / Priority Queue
difficulty: Hard
lists: [nc75, nc150]
schema:
  kind: design
  class: MedianFinder
  compare: exact
mistake_tags: [heaps-unbalanced, even-uses-one-middle, integer-average]
mistake_families: [state-update, wrong-model, arithmetic]
starter: |
  class MedianFinder:
      def __init__(self):
          pass

      def addNum(self, num: int) -> None:
          pass

      def findMedian(self) -> float:
          pass
complexity: {time: 'O(log n) add, O(1) median', space: 'O(n)'}
---

## summary
Support addNum(num) and findMedian() over a growing stream of integers. With an even count, the median is the mean of the two middle values.

## constraints
- -10^5 ≤ num ≤ 10^5
- findMedian is only called on a non-empty stream
- At most 5·10^4 calls

## pattern
Two heaps: a max-heap for the lower half and a min-heap for the upper half.

## key_insight
Keep every value in the lower heap ≤ every value in the upper heap, with sizes equal or the lower one bigger by one. The median then sits at the tops.

## invariant
len(low) − len(high) is 0 or 1, and −low[0] ≤ high[0]. Executable: findMedian equals the median of a sorted copy.

## approach
1. addNum: push to low (negated), move low's top to high, and if high grows larger, move its top back.
2. findMedian: −low[0] if sizes differ, else (−low[0] + high[0]) / 2.

O(log n) per add, O(1) per median.

## edge_cases
- One number.
- Even and odd counts.
- Negative numbers and an odd sum of the two middles.

## related
- kth-largest-element-in-a-stream
- merge-k-sorted-lists

## mistakes
- heaps-unbalanced: never moving numbers between the two heaps, so their sizes drift apart.
- even-uses-one-middle: returning only one middle value when the count is even.
- integer-average: averaging the two middles with integer division.

## hint_seeds
- L1: Where in a sorted stream is the median? How could two heaps keep exactly those values on top?
- L2: Replay the smallest failing operations: what do your two heaps hold after each add?
- L3: Check the size balance after each add and how you combine the two middle values.
- L4: Keep a max-heap of the lower half and a min-heap of the upper half, rebalance after each add so the lower half is equal or one larger, and average the tops with true division when sizes match.

```python reference
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []

    def addNum(self, num: int) -> None:
        heappush(self.low, -num)
        heappush(self.high, -heappop(self.low))
        if len(self.high) > len(self.low):
            heappush(self.low, -heappop(self.high))

    def findMedian(self) -> float:
        if len(self.low) > len(self.high):
            return float(-self.low[0])
        return (-self.low[0] + self.high[0]) / 2
```

```python brute
class MedianFinder:
    def __init__(self):
        self.vals = []

    def addNum(self, num: int) -> None:
        bisect.insort(self.vals, num)

    def findMedian(self) -> float:
        v, n = self.vals, len(self.vals)
        return float(v[n // 2]) if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2
```

```python generators
def gen_ops(rng, n):
    ops, args = ['MedianFinder', 'addNum'], [[], [rng.randint(-5, 5)]]
    for _ in range(rng.randint(1, n + 3)):
        if rng.random() < 0.6:
            ops.append('addNum'); args.append([rng.randint(-5, 5)])
        else:
            ops.append('findMedian'); args.append([])
    ops.append('findMedian'); args.append([])
    return {'ops': ops, 'args': args}

def valid(inp):
    ops = inp['ops']
    return ops[0] == 'MedianFinder' and len(ops) == len(inp['args']) and (len(ops) < 2 or ops[1] == 'addNum')
```

```json examples
[
  {"input": {"ops": ["MedianFinder", "addNum", "addNum", "findMedian", "addNum", "findMedian"], "args": [[], [1], [2], [], [3], []]}, "output": [null, null, null, 1.5, null, 2.0]}
]
```

```python bug
# heaps-unbalanced
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []

    def addNum(self, num: int) -> None:
        if not self.low or num <= -self.low[0]:
            heappush(self.low, -num)
        else:
            heappush(self.high, num)

    def findMedian(self) -> float:
        if len(self.low) > len(self.high):
            return float(-self.low[0])
        if len(self.high) > len(self.low):
            return float(self.high[0])
        return (-self.low[0] + self.high[0]) / 2
```

```python bug
# even-uses-one-middle
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []

    def addNum(self, num: int) -> None:
        heappush(self.low, -num)
        heappush(self.high, -heappop(self.low))
        if len(self.high) > len(self.low):
            heappush(self.low, -heappop(self.high))

    def findMedian(self) -> float:
        return float(-self.low[0])
```

```python bug
# integer-average
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []

    def addNum(self, num: int) -> None:
        heappush(self.low, -num)
        heappush(self.high, -heappop(self.low))
        if len(self.high) > len(self.low):
            heappush(self.low, -heappop(self.high))

    def findMedian(self) -> float:
        if len(self.low) > len(self.high):
            return float(-self.low[0])
        return float((-self.low[0] + self.high[0]) // 2)
```
