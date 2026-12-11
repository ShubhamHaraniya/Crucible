---
slug: same-tree
title: Same Tree
pattern: Trees
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: isSameTree
  params: [{name: p, type: TreeNode}, {name: q, type: TreeNode}]
  returns: bool
  compare: exact
mistake_tags: [root-only, missing-null-check, traversal-loses-shape]
mistake_families: [partial-check, edge-input, encoding]
complexity: {time: 'O(n)', space: 'O(h)'}
---

## summary
Return True if two binary trees have the same shape and the same values in the same places.

## constraints
- 0 ≤ nodes in each tree ≤ 100
- -10^4 ≤ Node.val ≤ 10^4

## pattern
Tree recursion on two trees at once.

## key_insight
Two trees match when both are empty, or both roots exist with equal values and both pairs of subtrees match.

## invariant
same(p, q) only returns True after checking existence, value, and both subtrees. Executable: the level-order arrays with null markers are equal.

## approach
1. If both are None: True. If one is None: False.
2. Return p.val == q.val and same(left, left) and same(right, right).

Time O(n).

## edge_cases
- Both empty.
- Same values, different shape: [1, 2] vs [1, null, 2].
- One empty, one not.

## related
- subtree-of-another-tree
- symmetric-tree

## mistakes
- root-only: comparing only the two roots.
- missing-null-check: reading .val before checking that both nodes exist.
- traversal-loses-shape: comparing preorder value lists without markers for missing children, which loses the shape.

## hint_seeds
- L1: When are two empty trees the same? What about one empty and one not?
- L2: Draw both trees of the smallest failing input. Where do they differ, and does your code look there?
- L3: Check the order of your None checks and whether shape is compared, not just values.
- L4: Handle both-None and one-None first, then compare values and recurse on both left children and both right children.

```python reference
class Solution:
    def isSameTree(self, p: Optional[TreeNode], q: Optional[TreeNode]) -> bool:
        if p is None or q is None:
            return p is q
        return p.val == q.val and self.isSameTree(p.left, q.left) and self.isSameTree(p.right, q.right)
```

```python brute
class Solution:
    def isSameTree(self, p: Optional[TreeNode], q: Optional[TreeNode]) -> bool:
        def ser(n):
            return '#' if n is None else f'({n.val},{ser(n.left)},{ser(n.right)})'
        return ser(p) == ser(q)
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
    a = _tree(rng, rng.randint(0, n), 0, 2)
    b = list(a) if rng.random() < 0.5 else _tree(rng, rng.randint(0, n), 0, 2)
    return {'p': a, 'q': b}

def gen_shape(rng, n):
    return rng.choice([{'p': [1, 2], 'q': [1, None, 2]}, {'p': [1], 'q': [1, 1]}, {'p': [], 'q': [0]},
                       {'p': [1, 2, 3], 'q': [1, 2, 3]}])

def valid(inp):
    return all(isinstance(inp[k], list) and len(inp[k]) <= 100 for k in ('p', 'q'))
```

```json examples
[
  {"input": {"p": [1, 2, 3], "q": [1, 2, 3]}, "output": true},
  {"input": {"p": [1, 2], "q": [1, null, 2]}, "output": false},
  {"input": {"p": [1, 2, 1], "q": [1, 1, 2]}, "output": false}
]
```

```python bug
# root-only
class Solution:
    def isSameTree(self, p: Optional[TreeNode], q: Optional[TreeNode]) -> bool:
        if p is None or q is None:
            return p is q
        return p.val == q.val
```

```python bug
# missing-null-check
class Solution:
    def isSameTree(self, p: Optional[TreeNode], q: Optional[TreeNode]) -> bool:
        if p is None and q is None:
            return True
        return p.val == q.val and self.isSameTree(p.left, q.left) and self.isSameTree(p.right, q.right)
```

```python bug
# traversal-loses-shape
class Solution:
    def isSameTree(self, p: Optional[TreeNode], q: Optional[TreeNode]) -> bool:
        def pre(n, out):
            if n:
                out.append(n.val)
                pre(n.left, out)
                pre(n.right, out)
            return out
        return pre(p, []) == pre(q, [])
```
