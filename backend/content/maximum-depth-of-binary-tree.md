---
slug: maximum-depth-of-binary-tree
title: Maximum Depth of Binary Tree
pattern: Trees
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: maxDepth
  params: [{name: root, type: TreeNode}]
  returns: int
  compare: exact
mistake_tags: [counts-edges, takes-min, left-only]
mistake_families: [off-by-one, wrong-comparison, partial-check]
complexity: {time: 'O(n)', space: 'O(h)'}
---

## summary
Return the number of nodes on the longest path from the root down to a leaf.

## constraints
- 0 ≤ number of nodes ≤ 10^4
- -100 ≤ Node.val ≤ 100

## pattern
Tree recursion (or BFS by levels).

## key_insight
depth(node) = 1 + max(depth(left), depth(right)), and an empty tree has depth 0.

## invariant
depth(None) == 0 and each call adds exactly one for its own node. Executable: the answer equals the number of levels in a BFS.

## approach
1. If root is None return 0.
2. Return 1 + max(maxDepth(left), maxDepth(right)).

Time O(n).

## edge_cases
- Empty tree: 0.
- A chain leaning right.
- One node: 1.

## related
- balanced-binary-tree
- diameter-of-binary-tree

## mistakes
- counts-edges: counting edges instead of nodes, so every answer is one short.
- takes-min: taking the smaller of the two subtree depths.
- left-only: following only the left child.

## hint_seeds
- L1: What is the depth of an empty tree, and how does a node add to its children's depths?
- L2: Count the levels of the smallest failing tree by hand. What does your code return?
- L3: Check your base case, which subtree you follow, and whether you take the deeper one.
- L4: Return 0 for None; otherwise 1 plus the larger of the two subtree depths.

```python reference
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if root is None:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
```

```python brute
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        depth, level = 0, [root] if root else []
        while level:
            depth += 1
            level = [c for n in level for c in (n.left, n.right) if c]
        return depth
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

def gen_tree(rng, n):
    return {'root': _tree(rng, rng.randint(0, n + 1))}

def valid(inp):
    return isinstance(inp['root'], list) and len(inp['root']) <= 200
```

```json examples
[
  {"input": {"root": [3, 9, 20, null, null, 15, 7]}, "output": 3},
  {"input": {"root": [1, null, 2]}, "output": 2}
]
```

```python bug
# counts-edges
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if root is None or (root.left is None and root.right is None):
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
```

```python bug
# takes-min
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if root is None:
            return 0
        return 1 + min(self.maxDepth(root.left), self.maxDepth(root.right))
```

```python bug
# left-only
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if root is None:
            return 0
        return 1 + self.maxDepth(root.left)
```
