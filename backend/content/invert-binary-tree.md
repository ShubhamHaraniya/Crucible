---
slug: invert-binary-tree
title: Invert Binary Tree
pattern: Trees
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: invertTree
  params: [{name: root, type: TreeNode}]
  returns: TreeNode
  compare: exact
mistake_tags: [no-recursion, overwrites-before-swap, returns-nothing]
mistake_families: [incomplete-work, state-update, wrong-output]
complexity: {time: 'O(n)', space: 'O(h)'}
---

## summary
Mirror a binary tree: swap the left and right child of every node, and return the root.

## constraints
- 0 ≤ number of nodes ≤ 100
- -100 ≤ Node.val ≤ 100

## pattern
Tree recursion. Inverting a tree means inverting both subtrees and swapping them.

## key_insight
Swap the two children in one step (both read before either is written), then recurse into each.

## invariant
After invert(node) returns, the subtree at node is the mirror of what it was. Executable: the level-order of the result read right-to-left per level equals the original.

## approach
1. If root is None, return None.
2. root.left, root.right = invert(root.right), invert(root.left).
3. Return root.

Time O(n).

## edge_cases
- Empty tree.
- One node.
- A tree that is a single chain.

## related
- same-tree
- maximum-depth-of-binary-tree

## mistakes
- no-recursion: swapping only the root's two children and never recursing.
- overwrites-before-swap: assigning root.left first and then reading the already-overwritten root.left for the right side.
- returns-nothing: inverting correctly but forgetting to return the root.

## hint_seeds
- L1: Inverting a tree is the same job on each subtree. What is the base case?
- L2: Draw the smallest failing tree and your result side by side. Which node is in the wrong place?
- L3: Check whether you recurse, whether a child is overwritten before it is read, and what you return.
- L4: Return None for an empty node; otherwise set left and right to the inverted right and left subtrees in one assignment, and return the node.

```python reference
class Solution:
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root:
            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)
        return root
```

```python brute
class Solution:
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root is None:
            return None
        return TreeNode(root.val, self.invertTree(root.right), self.invertTree(root.left))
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
  {"input": {"root": [4, 2, 7, 1, 3, 6, 9]}, "output": [4, 7, 2, 9, 6, 3, 1]},
  {"input": {"root": [2, 1, 3]}, "output": [2, 3, 1]},
  {"input": {"root": []}, "output": []}
]
```

```python bug
# no-recursion
class Solution:
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root:
            root.left, root.right = root.right, root.left
        return root
```

```python bug
# overwrites-before-swap
class Solution:
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root:
            root.left = self.invertTree(root.right)
            root.right = self.invertTree(root.left)
        return root
```

```python bug
# returns-nothing
class Solution:
    def invertTree(self, root: Optional[TreeNode]) -> Optional[TreeNode]:
        if root:
            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)
```
