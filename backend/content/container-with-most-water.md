---
slug: container-with-most-water
title: Container With Most Water
pattern: Two Pointers
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: maxArea
  params: [{name: height, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [moves-taller-side, width-off-by-one, uses-taller-wall]
mistake_families: [greedy-choice, off-by-one, wrong-comparison]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Each number is the height of a vertical line. Pick two lines that, with the x-axis, hold the most water, and return that amount.

## constraints
- 2 ≤ height.length ≤ 10^5
- 0 ≤ height[i] ≤ 10^4

## pattern
Two pointers from both ends. The width only shrinks as the pointers move, so the only hope for more water is a taller short side.

## key_insight
Water is limited by the shorter line. Moving the taller line inward can never help, so always move the shorter one.

## invariant
Every pair skipped by moving the shorter pointer holds no more water than a pair already measured. Executable: the answer equals the best over all pairs.

## approach
1. lo = 0, hi = n - 1, best = 0.
2. best = max(best, (hi - lo) * min(height[lo], height[hi])).
3. Move whichever side is shorter inward; repeat while lo < hi.

Time O(n), space O(1).

## edge_cases
- Two lines only.
- Equal heights at both ends.
- Zero heights.

## mistakes
- moves-taller-side: moving the taller pointer, which throws away the pairs that could have held more.
- width-off-by-one: measuring width as hi - lo + 1.
- uses-taller-wall: using max of the two heights, so water rises above the shorter wall.

## related
- trapping-rain-water
- 3sum

## hint_seeds
- L1: Which of the two lines limits the water? Which pointer is worth moving?
- L2: Compute the water for every pair of the smallest failing input. Which pair should win?
- L3: Check how your code measures width and height, and which pointer it moves.
- L4: Start at both ends, record (hi - lo) times the shorter height, and move the shorter side inward.

```python reference
class Solution:
    def maxArea(self, height: List[int]) -> int:
        lo, hi, best = 0, len(height) - 1, 0
        while lo < hi:
            best = max(best, (hi - lo) * min(height[lo], height[hi]))
            if height[lo] < height[hi]:
                lo += 1
            else:
                hi -= 1
        return best
```

```python brute
class Solution:
    def maxArea(self, height: List[int]) -> int:
        best = 0
        for i in range(len(height)):
            for j in range(i + 1, len(height)):
                best = max(best, (j - i) * min(height[i], height[j]))
        return best
```

```python generators
def gen_small(rng, n):
    return {'height': [rng.randint(0, 6) for _ in range(rng.randint(2, n + 2))]}

def gen_wide(rng, n):
    return {'height': [rng.randint(0, 100) for _ in range(rng.randint(2, n + 2))]}

def valid(inp):
    h = inp['height']
    return isinstance(h, list) and 2 <= len(h) <= 100000 and all(0 <= x <= 10000 for x in h)
```

```json examples
[
  {"input": {"height": [1, 8, 6, 2, 5, 4, 8, 3, 7]}, "output": 49},
  {"input": {"height": [1, 1]}, "output": 1}
]
```

```json edge
[
  {"input": {"height": [0, 0]}, "output": 0},
  {"input": {"height": [4, 3, 2, 1, 4]}, "output": 16}
]
```

```python bug
# moves-taller-side
class Solution:
    def maxArea(self, height: List[int]) -> int:
        lo, hi, best = 0, len(height) - 1, 0
        while lo < hi:
            best = max(best, (hi - lo) * min(height[lo], height[hi]))
            if height[lo] > height[hi]:
                lo += 1
            else:
                hi -= 1
        return best
```

```python bug
# width-off-by-one
class Solution:
    def maxArea(self, height: List[int]) -> int:
        lo, hi, best = 0, len(height) - 1, 0
        while lo < hi:
            best = max(best, (hi - lo + 1) * min(height[lo], height[hi]))
            if height[lo] < height[hi]:
                lo += 1
            else:
                hi -= 1
        return best
```

```python bug
# uses-taller-wall
class Solution:
    def maxArea(self, height: List[int]) -> int:
        lo, hi, best = 0, len(height) - 1, 0
        while lo < hi:
            best = max(best, (hi - lo) * max(height[lo], height[hi]))
            if height[lo] < height[hi]:
                lo += 1
            else:
                hi -= 1
        return best
```
