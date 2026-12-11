---
slug: implement-trie-prefix-tree
title: Implement Trie (Prefix Tree)
pattern: Tries
difficulty: Medium
lists: [nc75, nc150]
schema:
  kind: design
  class: Trie
  compare: exact
mistake_tags: [missing-end-marker, prefix-needs-end, overwrites-children]
mistake_families: [incomplete-work, wrong-model, state-update]
starter: |
  class Trie:
      def __init__(self):
          pass

      def insert(self, word: str) -> None:
          pass

      def search(self, word: str) -> bool:
          pass

      def startsWith(self, prefix: str) -> bool:
          pass
complexity: {time: 'O(L) per call', space: 'O(total inserted characters)'}
---

## summary
Build a trie with insert(word), search(word) (whole word stored?) and startsWith(prefix) (any stored word starts with it?).

## constraints
- 1 ≤ word.length, prefix.length ≤ 2000
- Lowercase English letters
- At most 3·10^4 calls in total

## pattern
Trie: a tree of characters where each path from the root spells a prefix.

## key_insight
Each node maps a character to a child and has a flag saying "a word ends here". search needs the flag; startsWith does not.

## invariant
After insert(w), walking w from the root succeeds and ends at a node with end = True. Executable: answers match a set of inserted words.

## approach
1. insert: walk/create children for each char, set end = True at the last node.
2. search: walk; return node exists and node.end.
3. startsWith: walk; return node exists.

Time O(len) per call.

## edge_cases
- A word that is a prefix of another ("ap" and "apple").
- search for a prefix that was never inserted as a word.
- Repeated inserts.

## related
- design-add-and-search-words-data-structure
- word-search-ii

## mistakes
- missing-end-marker: search returns True for any prefix, because word ends are not marked.
- prefix-needs-end: startsWith also demands a word end, so prefixes are rejected.
- overwrites-children: insert replaces existing child nodes, erasing words that share a prefix.

## hint_seeds
- L1: What does a node need to know beyond its children, so that search and startsWith can differ?
- L2: Replay the smallest failing operations by hand on a drawn trie. Which call answers wrongly?
- L3: Check how you mark word ends, when search checks them, and whether insert keeps existing children.
- L4: Store children in a dict per node plus an end flag; insert creates missing children and sets the flag; search needs the flag, startsWith only needs the path.

```python reference
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})
        node['$'] = True

    def _walk(self, s):
        node = self.root
        for c in s:
            if c not in node:
                return None
            node = node[c]
        return node

    def search(self, word: str) -> bool:
        node = self._walk(word)
        return bool(node and node.get('$'))

    def startsWith(self, prefix: str) -> bool:
        return self._walk(prefix) is not None
```

```python brute
class Trie:
    def __init__(self):
        self.words = set()

    def insert(self, word: str) -> None:
        self.words.add(word)

    def search(self, word: str) -> bool:
        return word in self.words

    def startsWith(self, prefix: str) -> bool:
        return any(w.startswith(prefix) for w in self.words)
```

```python generators
def _ops(rng, n, cls, kinds, word):
    ops, args = [cls], [[]]
    for _ in range(rng.randint(1, n + 3)):
        k = rng.choice(kinds)
        ops.append(k)
        args.append([word(rng)])
    return {'ops': ops, 'args': args}

def gen_ops(rng, n):
    word = lambda r: ''.join(r.choice('ab') for _ in range(r.randint(1, 3)))
    return _ops(rng, n, 'Trie', ['insert', 'insert', 'search', 'startsWith'], word)

def valid(inp):
    return inp['ops'][0] == 'Trie' and len(inp['ops']) == len(inp['args']) and len(inp['ops']) <= 3000
```

```json examples
[
  {"input": {"ops": ["Trie", "insert", "search", "search", "startsWith", "insert", "search"], "args": [[], ["apple"], ["apple"], ["app"], ["app"], ["app"], ["app"]]}, "output": [null, null, true, false, true, null, true]}
]
```

```python bug
# missing-end-marker
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})

    def _walk(self, s):
        node = self.root
        for c in s:
            if c not in node:
                return None
            node = node[c]
        return node

    def search(self, word: str) -> bool:
        return self._walk(word) is not None

    def startsWith(self, prefix: str) -> bool:
        return self._walk(prefix) is not None
```

```python bug
# prefix-needs-end
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for c in word:
            node = node.setdefault(c, {})
        node['$'] = True

    def _walk(self, s):
        node = self.root
        for c in s:
            if c not in node:
                return None
            node = node[c]
        return node

    def search(self, word: str) -> bool:
        node = self._walk(word)
        return bool(node and node.get('$'))

    def startsWith(self, prefix: str) -> bool:
        node = self._walk(prefix)
        return bool(node and node.get('$'))
```

```python bug
# overwrites-children
class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word: str) -> None:
        node = self.root
        for c in word:
            node[c] = {}
            node = node[c]
        node['$'] = True

    def _walk(self, s):
        node = self.root
        for c in s:
            if c not in node:
                return None
            node = node[c]
        return node

    def search(self, word: str) -> bool:
        node = self._walk(word)
        return bool(node and node.get('$'))

    def startsWith(self, prefix: str) -> bool:
        return self._walk(prefix) is not None
```
