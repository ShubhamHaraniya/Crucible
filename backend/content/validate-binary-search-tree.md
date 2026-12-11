---
slug: validate-binary-search-tree
title: Validate Binary Search Tree
pattern: Trees
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: isValidBST
  params: [{name: root, type: TreeNode}]
  returns: bool
  compare: exact
mistake_tags: [local-check-only, allows-duplicates, skips-right-subtree]
mistake_families: [partial-check, wrong-comparison, incomplete-work]
complexity: {time: 'O(n)', space: 'O(h)'}
---

## summary
Return True if the tree is a valid BST: every node is strictly greater than everything in its left subtree and strictly less than everything in its right.

## constraints
- 1 ≤ number of nodes ≤ 10^4
- -2^31 ≤ Node.val ≤ 2^31 - 1

## pattern
Tree recursion with bounds passed down.

## key_insight
Each node must fit inside an open interval set by all its ancestors, not just its parent.

## invariant
Every node visited lies strictly inside (low, high). Executable: the in-order traversal is strictly increasing.

## approach
1. check(node, low, high): None is valid.
2. Require low < node.val < high.
3. Recurse left with (low, node.val) and right with (node.val, high).

Time O(n).

## edge_cases
- A grandchild that breaks an ancestor's bound: [5, 4, 6, null, null, 3, 7].
- Equal values.
- Empty or single node.

## related
- kth-smallest-element-in-a-bst
- lowest-common-ancestor-of-a-binary-search-tree

## mistakes
- local-check-only: comparing each node only with its own children, which misses a deeper node on the wrong side of an ancestor.
- allows-duplicates: using ≤ instead of <, so equal values pass.
- skips-right-subtree: checking the left subtree recursively but never the right.

## hint_seeds
- L1: A node must respect every ancestor, not only its parent. What range of values is allowed at each node?
- L2: Write the in-order traversal of the smallest failing tree. Is it strictly increasing?
- L3: Your check misses a bound, accepts equal values, or skips a subtree.
- L4: Pass an open interval down the tree: the left child gets (low, node.val) and the right gets (node.val, high); every value must fall strictly inside.

```python reference
class Solution:
    def isValidBST(self, root: Optional[TreeNode]) -> bool:
        def ok(n, low, high):
            if n is None:
                return True
            return low < n.val < high and ok(n.left, low, n.val) and ok(n.right, n.val, high)
        return ok(root, float('-inf'), float('inf'))
```

```python brute
class Solution:
    def isValidBST(self, root: Optional[TreeNode]) -> bool:
        vals = []
        def ino(n):
            if n:
                ino(n.left)
                vals.append(n.val)
                ino(n.right)
        ino(root)
        return all(a < b for a, b in zip(vals, vals[1:]))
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
    nodes, root = {}, None
    for v in vals:
        if root is None:
            root, nodes[v] = v, [None, None]
            continue
        cur = root
        while True:
            side = 0 if v < cur else 1
            if nodes[cur][side] is None:
                nodes[cur][side], nodes[v] = v, [None, None]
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

def gen_bst(rng, n):
    tree = _bst(rng, rng.randint(1, n + 2))
    if rng.random() < 0.5:
        idx = [i for i, v in enumerate(tree) if v is not None]
        tree[rng.choice(idx)] = rng.randint(0, 30)
    return {'root': tree}

def gen_tree(rng, n):
    return {'root': _tree(rng, rng.randint(1, n + 1), 0, 6)}

def valid(inp):
    return isinstance(inp['root'], list) and 1 <= len(inp['root']) <= 200 and inp['root'][0] is not None
```

```json examples
[
  {"input": {"root": [2, 1, 3]}, "output": true},
  {"input": {"root": [5, 1, 4, null, null, 3, 6]}, "output": false},
  {"input": {"root": [5, 4, 6, null, null, 3, 7]}, "output": false}
]
```

```python bug
# local-check-only
class Solution:
    def isValidBST(self, root: Optional[TreeNode]) -> bool:
        if root is None:
            return True
        if root.left and root.left.val >= root.val:
            return False
        if root.right and root.right.val <= root.val:
            return False
        return self.isValidBST(root.left) and self.isValidBST(root.right)
```

```python bug
# allows-duplicates
class Solution:
    def isValidBST(self, root: Optional[TreeNode]) -> bool:
        def ok(n, low, high):
            if n is None:
                return True
            return low <= n.val <= high and ok(n.left, low, n.val) and ok(n.right, n.val, high)
        return ok(root, float('-inf'), float('inf'))
```

```python bug
# skips-right-subtree
class Solution:
    def isValidBST(self, root: Optional[TreeNode]) -> bool:
        def ok(n, low, high):
            if n is None:
                return True
            return low < n.val < high and ok(n.left, low, n.val)
        return ok(root, float('-inf'), float('inf'))
```
