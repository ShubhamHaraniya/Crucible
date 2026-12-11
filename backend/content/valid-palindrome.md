---
slug: valid-palindrome
title: Valid Palindrome
pattern: Two Pointers
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: isPalindrome
  params: [{name: s, type: str}]
  returns: bool
  compare: exact
mistake_tags: [case-sensitive-compare, digits-dropped, no-filtering]
mistake_families: [wrong-comparison, wrong-model, edge-input]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Given a string, keep only its letters and digits, ignore upper and lower case, and return True if what remains reads the same forwards and backwards.

## constraints
- 1 ≤ s.length ≤ 2·10^5
- s holds printable ASCII characters

## pattern
Two pointers. One pointer starts at each end; skip characters that do not count, compare the two that do, and move inwards.

## key_insight
"Alphanumeric" means letters and digits. Both the skipping rule and the case rule have to be applied before any comparison.

## invariant
Every pair of counted characters outside the two pointers has already matched, ignoring case. Executable: the filtered, lowercased prefix before i equals the reverse of the filtered suffix after j.

## approach
1. Set i = 0 and j = len(s) - 1.
2. Move i right and j left past characters that are not letters or digits.
3. If s[i].lower() != s[j].lower(), return False; otherwise step both inwards.
4. Return True once the pointers meet.

Time O(n), space O(1).

## edge_cases
- A string with no letters or digits, such as " " or ".,": True.
- Digits next to letters: "0P" is not a palindrome.
- Mixed case: "Aa" is a palindrome.

## mistakes
- case-sensitive-compare: comparing characters without lowercasing, so "Aa" fails.
- digits-dropped: filtering with isalpha, which throws away digits, so "0P" passes.
- no-filtering: reversing the raw string, so spaces and punctuation break real palindromes.

## related
- valid-palindrome-ii
- palindromic-substrings

## hint_seeds
- L1: Two pointers from both ends work here, but first decide which characters count and how to compare them.
- L2: What should your code return for "0P"? And for "Aa"?
- L3: Your filter or your comparison treats some characters differently from the problem's rule.
- L4: Skip anything that is not a letter or digit, compare lowercased characters from both ends, and move inwards.

```python reference
class Solution:
    def isPalindrome(self, s: str) -> bool:
        i, j = 0, len(s) - 1
        while i < j:
            while i < j and not s[i].isalnum():
                i += 1
            while i < j and not s[j].isalnum():
                j -= 1
            if s[i].lower() != s[j].lower():
                return False
            i, j = i + 1, j - 1
        return True
```

```python brute
class Solution:
    def isPalindrome(self, s: str) -> bool:
        kept = [c.lower() for c in s if c.isalnum()]
        return kept == kept[::-1]
```

```python generators
CHARS = 'abAB01 ,.:'

def gen_mirrored(rng, n):
    half = [rng.choice('abAB01') for _ in range(rng.randint(0, n))]
    mid = [rng.choice('aB0')] if rng.random() < 0.5 else []
    back = [c.swapcase() if rng.random() < 0.5 else c for c in reversed(half)]
    out = half + mid + back
    for _ in range(rng.randint(0, 3)):
        out.insert(rng.randint(0, len(out)), rng.choice(' ,.:'))
    return {'s': ''.join(out) or ' '}

def gen_random(rng, n):
    return {'s': ''.join(rng.choice(CHARS) for _ in range(rng.randint(1, n + 2)))}

def gen_digit_letter(rng, n):
    return {'s': ''.join(rng.choice('0P1a ') for _ in range(rng.randint(1, n + 1)))}

def valid(inp):
    s = inp['s']
    return isinstance(s, str) and 1 <= len(s) <= 200000 and all(32 <= ord(c) < 127 for c in s)
```

```json examples
[
  {"input": {"s": "A man, a plan, a canal: Panama"}, "output": true},
  {"input": {"s": "race a car"}, "output": false},
  {"input": {"s": " "}, "output": true}
]
```

```json edge
[
  {"input": {"s": "0P"}, "output": false},
  {"input": {"s": "Aa"}, "output": true},
  {"input": {"s": ".,"}, "output": true},
  {"input": {"s": "ab, c"}, "output": false}
]
```

```python bug
# case-sensitive-compare
class Solution:
    def isPalindrome(self, s: str) -> bool:
        kept = [c for c in s if c.isalnum()]
        return kept == kept[::-1]
```

```python bug
# digits-dropped
class Solution:
    def isPalindrome(self, s: str) -> bool:
        kept = [c.lower() for c in s if c.isalpha()]
        return kept == kept[::-1]
```

```python bug
# no-filtering
class Solution:
    def isPalindrome(self, s: str) -> bool:
        low = s.lower()
        return low == low[::-1]
```

```python invariants
def case_sensitive_compare(steps, inp, result):
    """Upper and lower case of a letter count as the same character."""
    kept = [c for c in inp['s'] if c.isalnum()]
    low = [c.lower() for c in kept]
    return not (low == low[::-1] and kept != kept[::-1]) or result is True

def digits_dropped(steps, inp, result):
    """Digits count: they are alphanumeric too."""
    full = [c.lower() for c in inp['s'] if c.isalnum()]
    alpha = [c.lower() for c in inp['s'] if c.isalpha()]
    return not (full != full[::-1] and alpha == alpha[::-1]) or result is False

def no_filtering(steps, inp, result):
    """Spaces and punctuation are skipped before comparing."""
    full = [c.lower() for c in inp['s'] if c.isalnum()]
    raw = inp['s'].lower()
    return not (full == full[::-1] and raw != raw[::-1]) or result is True
```
