---
slug: subtree-of-another-tree
title: Subtree of Another Tree
pattern: Trees
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: isSubtree
  params: [{name: root, type: TreeNode}, {name: subRoot, type: TreeNode}]
  returns: bool
  compare: exact
mistake_tags: [checks-root-only, value-not-structure, serialization-loses-shape]
mistake_families: [partial-check, wrong-model, encoding]
complexity: {time: 'O(m·n)', space: 'O(h)'}
---

## summary
Return True if some node of root, together with all its descendants, is exactly the tree subRoot.

## constraints
- 1 ≤ nodes in root ≤ 2000
- 1 ≤ nodes in subRoot ≤ 1000
- -10^4 ≤ Node.val ≤ 10^4

## pattern
Tree recursion: "same tree" tried at every node.

## key_insight
A subtree must match all the way down, so reuse a full same-tree check at each node of root.

## invariant
isSubtree(node) is True exactly when same(node, subRoot) or one of its children's calls is True. Executable: some node's level-order array equals subRoot's.

## approach
1. If root is None: False.
2. If same(root, subRoot): True.
3. Otherwise try root.left and root.right.

Time O(n·m).

## edge_cases
- subRoot matches a node but that node has extra children.
- Multi-digit and negative values.
- subRoot equals the whole tree.

## related
- same-tree
- serialize-and-deserialize-binary-tree

## mistakes
- checks-root-only: comparing subRoot only against the whole tree, never against deeper nodes.
- value-not-structure: checking that subRoot's root value appears somewhere, without comparing shapes.
- serialization-loses-shape: serialising without separators or null markers, so "12" looks like it contains "2".

## hint_seeds
- L1: A subtree has to match completely. Which check you already know can test that at one node?
- L2: Mark every node of the smallest failing root whose value equals subRoot's root. Does any full subtree match?
- L3: Your check either stops at the root, ignores shape, or compares text that can match across node boundaries.
- L4: At each node of root run a full same-tree comparison with subRoot; return True if any node matches.

```python reference
class Solution:
    def isSubtree(self, root: Optional[TreeNode], subRoot: Optional[TreeNode]) -> bool:
        def same(a, b):
            if a is None or b is None:
                return a is b
            return a.val == b.val and same(a.left, b.left) and same(a.right, b.right)
        if root is None:
            return False
        return same(root, subRoot) or self.isSubtree(root.left, subRoot) or self.isSubtree(root.right, subRoot)
```

```python brute
class Solution:
    def isSubtree(self, root: Optional[TreeNode], subRoot: Optional[TreeNode]) -> bool:
        def ser(n):
            return '#' if n is None else f'({n.val},{ser(n.left)},{ser(n.right)})'
        target = ser(subRoot)
        def walk(n):
            return n is not None and (ser(n) == target or walk(n.left) or walk(n.right))
        return walk(root)
```

```python generators
def _tree(rng, n, lo=-5, hi=5):
    if n <= 0:
        return []
    out, parents, count = [rng.randint(lo, hi)], [0], 1
    while count < n and parents:
        parents.pop(0)
        for _ in range(2):
            if count < n and rng.random() < 0.75:
                out.append(rng.randint(lo, hi))
                parents.append(len(out) - 1)
                count += 1
            else:
                out.append(None)
    while out and out[-1] is None:
        out.pop()
    return out

def _bst(rng, n, lo=0, hi=30):
    vals = rng.sample(range(lo, hi), min(n, hi - lo))
    nodes = {}
    root = None
    for v in vals:
        if root is None:
            root = v
            nodes[v] = [None, None]
            continue
        cur = root
        while True:
            side = 0 if v < cur else 1
            if nodes[cur][side] is None:
                nodes[cur][side] = v
                nodes[v] = [None, None]
                break
            cur = nodes[cur][side]
    out, q = [], [root] if root is not None else []
    while q:
        v = q.pop(0)
        out.append(v)
        if v is not None:
            q += nodes[v]
    while out and out[-1] is None:
        out.pop()
    return out

def gen_pair(rng, n):
    root = _tree(rng, rng.randint(1, n + 2), 0, 2)
    sub = _tree(rng, rng.randint(1, 3), 0, 2)
    return {'root': root, 'subRoot': sub}

def gen_digits(rng, n):
    return rng.choice([{'root': [12], 'subRoot': [2]}, {'root': [1, 2, 3], 'subRoot': [2]},
                       {'root': [3, 4, 5, 1, 2, None, None, None, None, 0], 'subRoot': [4, 1, 2]},
                       {'root': [1, 1], 'subRoot': [1]}])

def valid(inp):
    return all(isinstance(inp[k], list) and 1 <= len(inp[k]) <= 100 and inp[k][0] is not None for k in ('root', 'subRoot'))
```

```json examples
[
  {"input": {"root": [3, 4, 5, 1, 2], "subRoot": [4, 1, 2]}, "output": true},
  {"input": {"root": [3, 4, 5, 1, 2, null, null, null, null, 0], "subRoot": [4, 1, 2]}, "output": false}
]
```

```python bug
# checks-root-only
class Solution:
    def isSubtree(self, root: Optional[TreeNode], subRoot: Optional[TreeNode]) -> bool:
        def same(a, b):
            if a is None or b is None:
                return a is b
            return a.val == b.val and same(a.left, b.left) and same(a.right, b.right)
        return same(root, subRoot)
```

```python bug
# value-not-structure
class Solution:
    def isSubtree(self, root: Optional[TreeNode], subRoot: Optional[TreeNode]) -> bool:
        if root is None:
            return False
        return root.val == subRoot.val or self.isSubtree(root.left, subRoot) or self.isSubtree(root.right, subRoot)
```

```python bug
# serialization-loses-shape
class Solution:
    def isSubtree(self, root: Optional[TreeNode], subRoot: Optional[TreeNode]) -> bool:
        def ser(n):
            return '' if n is None else str(n.val) + ser(n.left) + ser(n.right)
        return ser(subRoot) in ser(root)
```
