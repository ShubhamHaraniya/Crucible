---
slug: climbing-stairs
title: Climbing Stairs
pattern: 1-D DP
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: climbStairs
  params: [{name: n, type: int}]
  returns: int
  compare: exact
mistake_tags: [shifted-fibonacci, three-step, linear-guess]
mistake_families: [initial-value, wrong-model, wrong-model]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
You climb n steps, 1 or 2 at a time. Return how many distinct ways reach the top.

## constraints
- 1 ≤ n ≤ 45

## pattern
1-D DP (Fibonacci recurrence).

## key_insight
The last move is either 1 step or 2 steps, so ways(n) = ways(n − 1) + ways(n − 2).

## invariant
After the loop step for i, (a, b) = (ways(i − 1), ways(i)). Executable: matches counting all 1/2 sequences.

## approach
1. a, b = 1, 1 (ways(0), ways(1)).
2. Repeat n − 1 times: a, b = b, a + b.
3. Return b.

Time O(n), space O(1).

## edge_cases
- n = 1 → 1.
- n = 2 → 2.
- Larger n grows like Fibonacci.

## related
- house-robber
- decode-ways

## mistakes
- shifted-fibonacci: returning ways(n − 1): the base cases are shifted by one.
- three-step: also allowing 3-step moves.
- linear-guess: assuming the answer grows linearly with n.

## hint_seeds
- L1: Think about the very last move. What are the options, and what is left before it?
- L2: Count the ways for n = 1, 2, 3, 4 by hand and compare with your output.
- L3: Check your base cases and how many earlier values you add.
- L4: ways(n) = ways(n − 1) + ways(n − 2) with ways(0) = ways(1) = 1, kept in two variables.

```python reference
class Solution:
    def climbStairs(self, n: int) -> int:
        a, b = 1, 1
        for _ in range(n - 1):
            a, b = b, a + b
        return b
```

```python brute
class Solution:
    def climbStairs(self, n: int) -> int:
        def ways(k):
            if k < 0:
                return 0
            if k == 0:
                return 1
            return ways(k - 1) + ways(k - 2)
        return ways(n)
```

```python generators
def gen_n(rng, n):
    return {'n': rng.randint(1, 18)}

def valid(inp):
    return 1 <= inp['n'] <= 45
```

```json examples
[
  {"input": {"n": 2}, "output": 2},
  {"input": {"n": 3}, "output": 3}
]
```

```python bug
# shifted-fibonacci
class Solution:
    def climbStairs(self, n: int) -> int:
        a, b = 0, 1
        for _ in range(n - 1):
            a, b = b, a + b
        return b
```

```python bug
# three-step
class Solution:
    def climbStairs(self, n: int) -> int:
        dp = [1, 1, 2] + [0] * n
        for i in range(3, n + 1):
            dp[i] = dp[i - 1] + dp[i - 2] + dp[i - 3]
        return dp[n]
```

```python bug
# linear-guess
class Solution:
    def climbStairs(self, n: int) -> int:
        return n
```
