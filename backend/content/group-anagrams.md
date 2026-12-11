---
slug: group-anagrams
title: Group Anagrams
pattern: Arrays & Hashing
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: groupAnagrams
  params: [{name: strs, type: 'List[str]'}]
  returns: List[List[str]]
  compare: unordered_nested
mistake_tags: [key-drops-counts, key-collides, group-drops-duplicates]
mistake_families: [wrong-model, wrong-model, duplicates]
complexity: {time: 'O(n·k)', space: 'O(n·k)'}
---

## summary
Given a list of lowercase words, put words that are rearrangements of each other into the same group and return the groups in any order.

## constraints
- 1 ≤ strs.length ≤ 10^4
- 0 ≤ strs[i].length ≤ 100
- Lowercase English letters only

## pattern
Arrays & hashing. Give every word a key that is identical for all its anagrams and different for everything else, then bucket by that key.

## key_insight
The sorted letters of a word (or its 26 letter counts) make a perfect key. Anything weaker, such as the set of letters or the sum of character codes, lets non-anagrams collide.

## invariant
Two words share a bucket exactly when their letter counts are equal, and every input word lands in exactly one bucket. Executable: `sum(len(g) for g in groups) == len(strs)`.

## approach
1. For each word, compute key = the word's letters sorted (or a tuple of 26 counts).
2. Append the word to groups[key].
3. Return the list of buckets.

Time O(n · k log k) with sorting, or O(n · k) with counts, for n words of length up to k.

## edge_cases
- The empty string is a word and groups with other empty strings.
- The same word appears twice: both copies stay in the group.
- Words with the same letters in different amounts: "aab" and "ab".

## mistakes
- key-drops-counts: using the set of letters as the key, so "aab" and "ab" share a group.
- key-collides: using the sum of character codes, so "ad" and "bc" share a group.
- group-drops-duplicates: storing groups as sets, which silently removes repeated words.

## related
- valid-anagram
- top-k-frequent-elements

## hint_seeds
- L1: Each word needs a key that every anagram shares and no other word does. What could that key be?
- L2: Put "aab" and "ab" through your key function. Do they get the same key?
- L3: Your key throws away information, or your groups lose repeated words.
- L4: Use the word's sorted letters as a dictionary key and append each word, duplicates included, to the list for its key.

```python reference
class Solution:
    def groupAnagrams(self, strs: List[str]) -> List[List[str]]:
        groups = {}
        for w in strs:
            groups.setdefault(''.join(sorted(w)), []).append(w)
        return list(groups.values())
```

```python brute
class Solution:
    def groupAnagrams(self, strs: List[str]) -> List[List[str]]:
        used = [False] * len(strs)
        out = []
        for i in range(len(strs)):
            if used[i]:
                continue
            group = [strs[i]]
            used[i] = True
            for j in range(i + 1, len(strs)):
                if not used[j] and Counter(strs[i]) == Counter(strs[j]):
                    group.append(strs[j])
                    used[j] = True
            out.append(group)
        return out
```

```python generators
def gen_shuffles(rng, n):
    bases = [''.join(rng.choice('abc') for _ in range(rng.randint(0, 3))) for _ in range(rng.randint(1, 3))]
    words = []
    for _ in range(rng.randint(1, n + 1)):
        w = list(rng.choice(bases))
        rng.shuffle(w)
        words.append(''.join(w))
    return {'strs': words}

def gen_tricky(rng, n):
    pool = ['ab', 'aab', 'abb', 'ba', 'ad', 'bc', '', 'a', 'a']
    return {'strs': [rng.choice(pool) for _ in range(rng.randint(1, n + 1))]}

def gen_random(rng, n):
    return {'strs': [''.join(rng.choice('abcd') for _ in range(rng.randint(0, 4))) for _ in range(rng.randint(1, n + 1))]}

def valid(inp):
    strs = inp['strs']
    return isinstance(strs, list) and 1 <= len(strs) <= 10000 and all(
        isinstance(w, str) and len(w) <= 100 and (w == '' or (w.isalpha() and w.islower())) for w in strs)
```

```json examples
[
  {"input": {"strs": ["eat", "tea", "tan", "ate", "nat", "bat"]}, "output": [["bat"], ["nat", "tan"], ["ate", "eat", "tea"]]},
  {"input": {"strs": [""]}, "output": [[""]]},
  {"input": {"strs": ["a"]}, "output": [["a"]]}
]
```

```json edge
[
  {"input": {"strs": ["aab", "ab"]}, "output": [["aab"], ["ab"]]},
  {"input": {"strs": ["ad", "bc"]}, "output": [["ad"], ["bc"]]},
  {"input": {"strs": ["a", "a"]}, "output": [["a", "a"]]}
]
```

```python bug
# key-drops-counts
class Solution:
    def groupAnagrams(self, strs: List[str]) -> List[List[str]]:
        groups = {}
        for w in strs:
            groups.setdefault(''.join(sorted(set(w))), []).append(w)
        return list(groups.values())
```

```python bug
# key-collides
class Solution:
    def groupAnagrams(self, strs: List[str]) -> List[List[str]]:
        groups = {}
        for w in strs:
            groups.setdefault(sum(map(ord, w)), []).append(w)
        return list(groups.values())
```

```python bug
# group-drops-duplicates
class Solution:
    def groupAnagrams(self, strs: List[str]) -> List[List[str]]:
        groups = {}
        for w in strs:
            groups.setdefault(''.join(sorted(w)), set()).add(w)
        return [list(g) for g in groups.values()]
```

```python invariants
def key_collides(steps, inp, result):
    """Words in one group are made of the same letters."""
    return all(len({frozenset(w) for w in g}) <= 1 for g in result)

def key_drops_counts(steps, inp, result):
    """Words in one group use each letter the same number of times."""
    return all(len({tuple(sorted(Counter(w).items())) for w in g}) <= 1 for g in result)

def group_drops_duplicates(steps, inp, result):
    """Every input word appears in the output, repeats included."""
    return sorted(w for g in result for w in g) == sorted(inp['strs'])
```
