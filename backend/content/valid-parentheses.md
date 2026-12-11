---
slug: valid-parentheses
title: Valid Parentheses
pattern: Stack
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: isValid
  params: [{name: s, type: str}]
  returns: bool
  compare: exact
mistake_tags: [counts-ignore-order, stack-not-empty-at-end, pop-empty-stack]
mistake_families: [ordering, incomplete-work, edge-input]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given a string of the characters ( ) [ ] { }, return True if every opening bracket is closed by the same type of bracket, in the right order.

## constraints
- 1 ≤ s.length ≤ 10^4
- s holds only '()[]{}'

## pattern
Stack. The most recently opened bracket must be the first one closed, which is exactly last-in, first-out.

## key_insight
Counting brackets is not enough: "([)]" has balanced counts but closes in the wrong order. Only the top of the stack may be closed.

## invariant
The stack holds the opening brackets that are still unclosed, in the order they were opened. Executable: at every step, the stack equals the unmatched openers of the prefix read so far.

## approach
1. For an opening bracket, push it.
2. For a closing bracket, return False if the stack is empty or its top is not the matching opener; otherwise pop.
3. At the end, return True only if the stack is empty.

Time O(n), space O(n).

## edge_cases
- Starts with a closing bracket: ")".
- Only opening brackets: "((".
- Crossed types: "([)]".
- Nested types: "{[]}".

## mistakes
- counts-ignore-order: checking that each type has as many openers as closers, which accepts "([)]".
- stack-not-empty-at-end: returning True after the loop without checking for leftover openers, which accepts "((".
- pop-empty-stack: popping before checking the stack has anything, which crashes on ")".

## related
- generate-parentheses
- min-stack

## hint_seeds
- L1: Which bracket must be closed first? Which data structure gives you the most recent item first?
- L2: Try "([)]" and "((" on your code. Which one should fail, and why?
- L3: Your code accepts a string that leaves openers unclosed, or closes them in the wrong order, or pops from an empty stack.
- L4: Push openers; on a closer, the stack must be non-empty and its top must match, then pop; at the end the stack must be empty.

```python reference
class Solution:
    def isValid(self, s: str) -> bool:
        pairs = {')': '(', ']': '[', '}': '{'}
        stack = []
        for c in s:
            if c in pairs:
                if not stack or stack[-1] != pairs[c]:
                    return False
                stack.pop()
            else:
                stack.append(c)
        return not stack
```

```python brute
class Solution:
    def isValid(self, s: str) -> bool:
        prev = None
        while prev != s:
            prev = s
            s = s.replace('()', '').replace('[]', '').replace('{}', '')
        return s == ''
```

```python generators
def _balanced(rng, n):
    if n <= 0:
        return ''
    a, b = rng.choice(['()', '[]', '{}'])
    inner = rng.randint(0, n - 1)
    return a + _balanced(rng, inner) + b + _balanced(rng, n - 1 - inner)

def gen_balanced(rng, n):
    return {'s': _balanced(rng, rng.randint(1, max(1, n // 2 + 1)))}

def gen_broken(rng, n):
    s = list(_balanced(rng, rng.randint(1, max(1, n // 2 + 1))))
    move = rng.choice(['swap', 'drop', 'add'])
    if move == 'swap' and len(s) > 1:
        i = rng.randrange(len(s) - 1)
        s[i], s[i + 1] = s[i + 1], s[i]
    elif move == 'drop':
        s.pop(rng.randrange(len(s)))
    else:
        s.insert(rng.randint(0, len(s)), rng.choice('([{)]}'))
    return {'s': ''.join(s) or ')'}

def gen_random(rng, n):
    return {'s': ''.join(rng.choice('()[]') for _ in range(rng.randint(1, n + 1)))}

def valid(inp):
    s = inp['s']
    return isinstance(s, str) and 1 <= len(s) <= 10000 and all(c in '()[]{}' for c in s)
```

```json examples
[
  {"input": {"s": "()"}, "output": true},
  {"input": {"s": "()[]{}"}, "output": true},
  {"input": {"s": "(]"}, "output": false},
  {"input": {"s": "([])"}, "output": true}
]
```

```json edge
[
  {"input": {"s": ")"}, "output": false},
  {"input": {"s": "(("}, "output": false},
  {"input": {"s": "([)]"}, "output": false},
  {"input": {"s": "{[]}"}, "output": true}
]
```

```python bug
# counts-ignore-order
class Solution:
    def isValid(self, s: str) -> bool:
        return all(s.count(a) == s.count(b) for a, b in ['()', '[]', '{}'])
```

```python bug
# stack-not-empty-at-end
class Solution:
    def isValid(self, s: str) -> bool:
        pairs = {')': '(', ']': '[', '}': '{'}
        stack = []
        for c in s:
            if c in pairs:
                if not stack or stack[-1] != pairs[c]:
                    return False
                stack.pop()
            else:
                stack.append(c)
        return True
```

```python bug
# pop-empty-stack
class Solution:
    def isValid(self, s: str) -> bool:
        pairs = {')': '(', ']': '[', '}': '{'}
        stack = []
        for c in s:
            if c in pairs:
                if stack.pop() != pairs[c]:
                    return False
            else:
                stack.append(c)
        return not stack
```

```python invariants
def counts_ignore_order(steps, inp, result):
    """Brackets must close in reverse order of opening, not just in equal numbers."""
    s = inp['s']
    balanced_counts = all(s.count(a) == s.count(b) for a, b in ['()', '[]', '{}'])
    stack, ok = [], True
    for c in s:
        if c in '([{':
            stack.append(c)
        elif not stack or '([{'[')]}'.index(c)] != stack.pop():
            ok = False
            break
    ok = ok and not stack
    return not (balanced_counts and not ok) or result is False

def stack_not_empty_at_end(steps, inp, result):
    """More openers than closers can never be valid."""
    s = inp['s']
    return sum(c in '([{' for c in s) <= sum(c in ')]}' for c in s) or result is False
```
