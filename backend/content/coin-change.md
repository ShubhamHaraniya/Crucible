---
slug: coin-change
title: Coin Change
pattern: 1-D DP
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: coinChange
  params: [{name: coins, type: 'List[int]'}, {name: amount, type: int}]
  returns: int
  compare: exact
mistake_tags: [greedy-largest, unreachable-zero, single-coin-type]
mistake_families: [greedy-choice, initial-value, greedy-choice]
complexity: {time: 'O(amount · coins)', space: 'O(amount)'}
---

## summary
Given coin values (unlimited supply) and an amount, return the fewest coins that sum to the amount, or −1 if it cannot be made.

## constraints
- 1 ≤ coins.length ≤ 12
- 1 ≤ coins[i] ≤ 2^31 - 1
- 0 ≤ amount ≤ 10^4

## pattern
Unbounded knapsack DP.

## key_insight
dp[a] = 1 + min(dp[a − c]) over coins c ≤ a. Unreachable amounts stay at infinity so they never look cheap.

## invariant
dp[a] is the fewest coins for amount a (inf if impossible). Executable: matches a BFS over amounts.

## approach
1. dp = [0] + [inf] * amount.
2. For a in 1..amount, for c in coins: dp[a] = min(dp[a], dp[a − c] + 1).
3. Return dp[amount] or −1.

Time O(amount · len(coins)).

## edge_cases
- amount = 0 → 0.
- Impossible amount → −1.
- Greedy fails (coins [1, 3, 4], amount 6).

## related
- combination-sum
- word-break

## mistakes
- greedy-largest: always taking the largest coin that fits.
- unreachable-zero: leaving unreachable amounts at 0, so impossible amounts look free.
- single-coin-type: only trying to pay with one coin type at a time.

## hint_seeds
- L1: Why can taking the biggest coin first be wrong? Try coins [1, 3, 4] and amount 6.
- L2: Work out the fewest coins for the smallest failing input by hand.
- L3: Check what you start unreachable amounts at and which coins each amount considers.
- L4: dp[0] = 0, everything else infinity; for each amount take 1 + the best dp[amount − coin]; return −1 if still infinity.

```python reference
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        dp = [0] + [float('inf')] * amount
        for a in range(1, amount + 1):
            for c in coins:
                if c <= a:
                    dp[a] = min(dp[a], dp[a - c] + 1)
        return dp[amount] if dp[amount] != float('inf') else -1
```

```python brute
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        seen, frontier, steps = {0}, [0], 0
        while frontier:
            if amount in frontier:
                return steps
            nxt = []
            for v in frontier:
                for c in coins:
                    if v + c <= amount and v + c not in seen:
                        seen.add(v + c)
                        nxt.append(v + c)
            frontier, steps = nxt, steps + 1
        return -1
```

```python generators
def gen_coins(rng, n):
    return {'coins': rng.sample(range(1, 9), rng.randint(1, 3)), 'amount': rng.randint(0, 15)}

def gen_no_one(rng, n):
    return {'coins': rng.sample(range(2, 9), rng.randint(1, 3)), 'amount': rng.randint(1, 15)}

def valid(inp):
    c = inp['coins']
    return 1 <= len(c) <= 12 and len(set(c)) == len(c) and all(c_ >= 1 for c_ in c) and 0 <= inp['amount'] <= 10000
```

```json examples
[
  {"input": {"coins": [1, 2, 5], "amount": 11}, "output": 3},
  {"input": {"coins": [2], "amount": 3}, "output": -1},
  {"input": {"coins": [1], "amount": 0}, "output": 0}
]
```

```python bug
# greedy-largest
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        count = 0
        for c in sorted(coins, reverse=True):
            count += amount // c
            amount %= c
        return count if amount == 0 else -1
```

```python bug
# unreachable-zero
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        dp = [0] * (amount + 1)
        for a in range(1, amount + 1):
            best = float('inf')
            for c in coins:
                if c <= a:
                    best = min(best, dp[a - c] + 1)
            dp[a] = best if best != float('inf') else 0
        return dp[amount] if amount == 0 or dp[amount] else -1
```

```python bug
# single-coin-type
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        options = [amount // c for c in coins if amount % c == 0]
        return min(options) if options else -1
```
