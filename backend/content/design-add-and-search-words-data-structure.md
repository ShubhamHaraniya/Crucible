---
slug: design-add-and-search-words-data-structure
title: Design Add and Search Words Data Structure
pattern: Tries
difficulty: Medium
lists: [nc75, nc150]
schema:
  kind: design
  class: WordDictionary
  compare: exact
mistake_tags: [dot-literal, no-backtracking, missing-end-marker]
mistake_families: [wrong-model, greedy-choice, incomplete-work]
starter: |
  class WordDictionary:
      def __init__(self):
          pass

      def addWord(self, word: str) -> None:
          pass

      def search(self, word: str) -> bool:
          pass
complexity: {time: 'O(L) to add, O(26^d · L) to search with d dots', space: 'O(total characters)'}
---

## summary
Support addWord(word) and search(word), where "." in a search matches any single letter.

## constraints
- 1 ≤ word.length ≤ 25
- addWord gets lowercase letters; search may also use "."
- At most 2 dots per search
- At most 10^4 calls

## pattern
Trie plus depth-first search for wildcards.

## key_insight
At a ".", any child may lead to a match, so try every child and succeed if one works.

## invariant
search(i, node) is True exactly when word[i:] can be completed from node to a word end. Executable: answers match a regex fullmatch over the stored words.

## approach
1. addWord: ordinary trie insert with an end flag.
2. search: dfs(i, node); at ".", recurse into every child; at a letter, follow that child; at the end, require the flag.

Time O(26^k) worst case for k dots.

## edge_cases
- All dots.
- A search that matches only a prefix of a stored word.
- Several stored words sharing a prefix.

## related
- implement-trie-prefix-tree
- word-search-ii

## mistakes
- dot-literal: treating "." as an ordinary character.
- no-backtracking: following only the first child at a ".", without trying the others.
- missing-end-marker: not marking word ends, so a prefix of a stored word matches.

## hint_seeds
- L1: A "." could be any letter. How many branches might you need to try there?
- L2: Replay the smallest failing operations on a drawn trie. Which branch does your search miss?
- L3: Check what "." does, whether a failed branch lets you try the next one, and how word ends are checked.
- L4: Use a trie with end flags; search depth-first, and at a "." try every child, returning True if any path reaches a word end.

```python reference
class WordDictionary:
    def __init__(self):
        self.root = {}

    def addWord(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})
        node['$'] = True

    def search(self, word: str) -> bool:
        def dfs(i, node):
            if i == len(word):
                return '$' in node
            c = word[i]
            if c == '.':
                return any(dfs(i + 1, child) for k, child in node.items() if k != '$')
            return c in node and dfs(i + 1, node[c])
        return dfs(0, self.root)
```

```python brute
import re

class WordDictionary:
    def __init__(self):
        self.words = set()

    def addWord(self, word: str) -> None:
        self.words.add(word)

    def search(self, word: str) -> bool:
        return any(re.fullmatch(word, w) for w in self.words)
```

```python generators
def gen_ops(rng, n):
    add = lambda r: ''.join(r.choice('ab') for _ in range(r.randint(1, 3)))
    find = lambda r: ''.join(r.choice('ab.') for _ in range(r.randint(1, 3)))
    ops, args = ['WordDictionary'], [[]]
    for _ in range(rng.randint(1, n + 3)):
        if rng.random() < 0.5:
            ops.append('addWord'); args.append([add(rng)])
        else:
            ops.append('search'); args.append([find(rng)])
    return {'ops': ops, 'args': args}

def valid(inp):
    return inp['ops'][0] == 'WordDictionary' and len(inp['ops']) == len(inp['args'])
```

```json examples
[
  {"input": {"ops": ["WordDictionary", "addWord", "addWord", "addWord", "search", "search", "search", "search"], "args": [[], ["bad"], ["dad"], ["mad"], ["pad"], ["bad"], [".ad"], ["b.."]]}, "output": [null, null, null, null, false, true, true, true]}
]
```

```python bug
# dot-literal
class WordDictionary:
    def __init__(self):
        self.root = {}

    def addWord(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})
        node['$'] = True

    def search(self, word: str) -> bool:
        node = self.root
        for c in word:
            if c not in node:
                return False
            node = node[c]
        return '$' in node
```

```python bug
# no-backtracking
class WordDictionary:
    def __init__(self):
        self.root = {}

    def addWord(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})
        node['$'] = True

    def search(self, word: str) -> bool:
        def dfs(i, node):
            if i == len(word):
                return '$' in node
            c = word[i]
            if c == '.':
                kids = [child for k, child in node.items() if k != '$']
                return bool(kids) and dfs(i + 1, kids[0])
            return c in node and dfs(i + 1, node[c])
        return dfs(0, self.root)
```

```python bug
# missing-end-marker
class WordDictionary:
    def __init__(self):
        self.root = {}

    def addWord(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})

    def search(self, word: str) -> bool:
        def dfs(i, node):
            if i == len(word):
                return True
            c = word[i]
            if c == '.':
                return any(dfs(i + 1, child) for child in node.values())
            return c in node and dfs(i + 1, node[c])
        return dfs(0, self.root)
```
