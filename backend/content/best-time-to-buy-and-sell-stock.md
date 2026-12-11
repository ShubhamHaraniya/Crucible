---
slug: best-time-to-buy-and-sell-stock
title: Best Time to Buy and Sell Stock
pattern: Sliding Window
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: maxProfit
  params: [{name: prices, type: 'List[int]'}]
  returns: int
  compare: exact
mistake_tags: [ignores-time-order, adjacent-days-only, negative-start-profit]
mistake_families: [ordering, partial-check, initial-value]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Given a stock's price on each day, buy on one day and sell on a later day to make the most money. Return that profit, or 0 if no trade makes money.

## constraints
- 1 ≤ prices.length ≤ 10^5
- 0 ≤ prices[i] ≤ 10^4

## pattern
Sliding window (or a running minimum). For each day as the selling day, the best buying day is the cheapest day before it.

## key_insight
The buy must come before the sell. Tracking the lowest price seen so far keeps that order automatically.

## invariant
At day i, `low` is the minimum of prices[0..i] and `best` is the best profit from any buy-then-sell pair within days 0..i, never below 0. Executable: `low == min(prices[:i+1])` and `best >= 0`.

## approach
1. Start with low = prices[0] and best = 0.
2. For each price p, set best = max(best, p - low), then low = min(low, p).
3. Return best.

Time O(n), space O(1).

## edge_cases
- One day: 0.
- Prices only fall: 0, never a negative number.
- The lowest price comes after the highest price.

## mistakes
- ignores-time-order: returning max(prices) - min(prices), which can sell before buying.
- adjacent-days-only: only comparing each day with the day before, which misses trades that span several days.
- negative-start-profit: starting best at prices[1] - prices[0], which can be negative and fails with a single day.

## related
- best-time-to-buy-and-sell-stock-with-cooldown
- maximum-subarray

## hint_seeds
- L1: For each possible selling day, which buying day would be best?
- L2: Try prices = [5, 1]. Can you sell before you buy?
- L3: Your profit either ignores the order of days, only looks one day back, or can drop below zero.
- L4: Keep the lowest price seen so far; on each day, compare today's price minus that low with your best profit.

```python reference
class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        low, best = prices[0], 0
        for p in prices:
            best = max(best, p - low)
            low = min(low, p)
        return best
```

```python brute
class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        best = 0
        for i in range(len(prices)):
            for j in range(i + 1, len(prices)):
                best = max(best, prices[j] - prices[i])
        return best
```

```python generators
def gen_walk(rng, n):
    p = rng.randint(0, 20)
    out = []
    for _ in range(rng.randint(1, n + 1)):
        p = max(0, p + rng.randint(-5, 5))
        out.append(p)
    return {'prices': out}

def gen_falling(rng, n):
    return {'prices': sorted((rng.randint(0, 50) for _ in range(rng.randint(1, n + 1))), reverse=True)}

def gen_random(rng, n):
    return {'prices': [rng.randint(0, 10) for _ in range(rng.randint(1, n + 1))]}

def valid(inp):
    p = inp['prices']
    return isinstance(p, list) and 1 <= len(p) <= 100000 and all(isinstance(x, int) and 0 <= x <= 10000 for x in p)
```

```json examples
[
  {"input": {"prices": [7, 1, 5, 3, 6, 4]}, "output": 5},
  {"input": {"prices": [7, 6, 4, 3, 1]}, "output": 0}
]
```

```json edge
[
  {"input": {"prices": [5]}, "output": 0},
  {"input": {"prices": [5, 1]}, "output": 0},
  {"input": {"prices": [2, 4, 1]}, "output": 2},
  {"input": {"prices": [1, 2, 3, 4]}, "output": 3}
]
```

```python bug
# ignores-time-order
class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        return max(prices) - min(prices)
```

```python bug
# adjacent-days-only
class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        best = 0
        for i in range(1, len(prices)):
            best = max(best, prices[i] - prices[i - 1])
        return best
```

```python bug
# negative-start-profit
class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        low, best = prices[0], prices[1] - prices[0]
        for p in prices[1:]:
            best = max(best, p - low)
            low = min(low, p)
        return best
```

```python invariants
def negative_start_profit(steps, inp, result):
    """Profit is never negative: not trading earns 0."""
    return result >= 0

def ignores_time_order(steps, inp, result):
    """Profit never exceeds the best sale that comes after its purchase."""
    p = inp['prices']
    best = max([p[j] - p[i] for i in range(len(p)) for j in range(i + 1, len(p))] + [0])
    return result <= best

def adjacent_days_only(steps, inp, result):
    """Profit is at least any later price minus any earlier price."""
    p = inp['prices']
    return all(result >= p[j] - p[i] for i in range(len(p)) for j in range(i + 1, len(p)))
```
