---
slug: valid-anagram
title: Valid Anagram
pattern: Arrays & Hashing
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: isAnagram
  params: [{name: s, type: str}, {name: t, type: str}]
  returns: bool
  compare: exact
mistake_tags: [set-ignores-counts, one-direction-check, counts-not-zeroed]
mistake_families: [wrong-model, partial-check, wrong-comparison]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Given two lowercase strings, return True if one is a rearrangement of the other: the same letters, each used the same number of times.

## constraints
- 1 ≤ s.length, t.length ≤ 5·10^4
- s and t hold lowercase English letters

## pattern
Arrays & hashing. Two strings are anagrams exactly when their letter counts match, and a count map (or a 26-slot array) builds that in one pass.

## key_insight
Counts matter, not just which letters appear. "aab" and "abb" use the same letters but are not anagrams.

## invariant
After processing both strings, every letter's count in s minus its count in t is zero. Executable: `all(v == 0 for v in diff.values())`.

## approach
1. If the lengths differ, return False.
2. Add 1 for each letter of s and subtract 1 for each letter of t.
3. Return True only if every count ends at zero.

Time O(n), space O(1) because the alphabet has 26 letters.

## edge_cases
- Different lengths: always False.
- Same letters, different counts: "aab" vs "abb".
- t has a letter s never uses.
- One-character strings.

## mistakes
- set-ignores-counts: comparing set(s) with set(t), which forgets how many times each letter appears.
- one-direction-check: checking that every letter of s has a matching count in t, but never checking letters that only t has.
- counts-not-zeroed: accepting any non-negative leftover count, so t can be shorter than s.

## related
- group-anagrams
- contains-duplicate

## hint_seeds
- L1: Anagrams use the same letters the same number of times. What would let you compare counts?
- L2: Try s = "aab" and t = "abb". Do both strings use each letter the same number of times?
- L3: Your check only looks at one of the two strings, or only at which letters appear.
- L4: Compare lengths first, then count each letter of s up and each letter of t down; every count must end at zero.

```python reference
class Solution:
    def isAnagram(self, s: str, t: str) -> bool:
        if len(s) != len(t):
            return False
        diff = {}
        for a, b in zip(s, t):
            diff[a] = diff.get(a, 0) + 1
            diff[b] = diff.get(b, 0) - 1
        return all(v == 0 for v in diff.values())
```

```python brute
class Solution:
    def isAnagram(self, s: str, t: str) -> bool:
        return sorted(s) == sorted(t)
```

```python generators
def gen_shuffled(rng, n):
    s = ''.join(rng.choice('abc') for _ in range(rng.randint(1, n + 1)))
    t = list(s)
    rng.shuffle(t)
    return {'s': s, 't': ''.join(t)}

def gen_near(rng, n):
    s = ''.join(rng.choice('abcd') for _ in range(rng.randint(1, n + 1)))
    t = list(s)
    rng.shuffle(t)
    move = rng.choice(['swap', 'add', 'drop'])
    if move == 'swap':
        t[rng.randrange(len(t))] = rng.choice('abcd')
    elif move == 'add':
        t.append(rng.choice('abcd'))
    elif len(t) > 1:
        t.pop(rng.randrange(len(t)))
    return {'s': s, 't': ''.join(t)}

def gen_random(rng, n):
    return {'s': ''.join(rng.choice('ab') for _ in range(rng.randint(1, n + 1))),
            't': ''.join(rng.choice('ab') for _ in range(rng.randint(1, n + 1)))}

def valid(inp):
    return all(isinstance(inp[k], str) and 1 <= len(inp[k]) <= 50000 and inp[k].islower() and inp[k].isalpha()
               for k in ('s', 't'))
```

```json examples
[
  {"input": {"s": "anagram", "t": "nagaram"}, "output": true},
  {"input": {"s": "rat", "t": "car"}, "output": false}
]
```

```json edge
[
  {"input": {"s": "aab", "t": "abb"}, "output": false},
  {"input": {"s": "a", "t": "ab"}, "output": false},
  {"input": {"s": "ab", "t": "a"}, "output": false},
  {"input": {"s": "a", "t": "a"}, "output": true}
]
```

```python bug
# set-ignores-counts
class Solution:
    def isAnagram(self, s: str, t: str) -> bool:
        return set(s) == set(t)
```

```python bug
# one-direction-check
class Solution:
    def isAnagram(self, s: str, t: str) -> bool:
        for c in s:
            if s.count(c) != t.count(c):
                return False
        return True
```

```python bug
# counts-not-zeroed
class Solution:
    def isAnagram(self, s: str, t: str) -> bool:
        count = {}
        for c in s:
            count[c] = count.get(c, 0) + 1
        for c in t:
            if c not in count:
                return False
            count[c] -= 1
        return all(v >= 0 for v in count.values())
```

```python invariants
def set_ignores_counts(steps, inp, result):
    """The same letters in different amounts are not anagrams."""
    s, t = inp['s'], inp['t']
    return not (set(s) == set(t) and Counter(s) != Counter(t)) or result is False

def one_direction_check(steps, inp, result):
    """A letter that only t uses means the strings are not anagrams."""
    return not (set(inp['t']) - set(inp['s'])) or result is False

def counts_not_zeroed(steps, inp, result):
    """Strings of different lengths are never anagrams."""
    return len(inp['s']) == len(inp['t']) or result is False
```
