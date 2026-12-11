---
slug: lowest-common-ancestor-of-a-binary-search-tree
title: Lowest Common Ancestor of a Binary Search Tree
pattern: Trees
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: lowestCommonAncestor
  params: [{name: root, type: TreeNode}, {name: p, type: TreeNodeRef}, {name: q, type: TreeNodeRef}]
  returns: TreeNodeVal
  compare: exact
mistake_tags: [returns-root, follows-one-node, wrong-direction]
mistake_families: [partial-check, partial-check, wrong-comparison]
complexity: {time: 'O(h)', space: 'O(1)'}
---

## summary
In a binary search tree, return the deepest node that has both p and q as descendants (a node counts as its own descendant). Inputs name p and q by value.

## constraints
- 2 ≤ number of nodes ≤ 10^5
- All values are distinct
- p and q are different and both exist in the BST

## pattern
Binary search tree property: smaller values on the left, larger on the right.

## key_insight
Walk down from the root: if both values are smaller go left, if both are larger go right; the first node where they split (or that equals one of them) is the answer.

## invariant
p and q are always inside the subtree of the current node. Executable: the answer is an ancestor of both and neither child of it is.

## approach
1. node = root.
2. While both p and q are less than node, go left; while both are greater, go right.
3. Otherwise return node.

Time O(h).

## edge_cases
- p is an ancestor of q.
- p and q on opposite sides of the root.
- p == root.

## related
- lowest-common-ancestor-of-a-binary-tree
- validate-binary-search-tree

## mistakes
- returns-root: returning the root without checking where p and q lie.
- follows-one-node: steering by p alone, so the search walks past the split point.
- wrong-direction: going left when both values are larger, which walks away from both nodes.

## hint_seeds
- L1: The tree is a BST. What do the values of p and q tell you about which side to search?
- L2: Trace your walk on the smallest failing tree. At which node do p and q first end up on different sides?
- L3: Check the direction you move and whether both values decide it.
- L4: From the root, move left while both values are smaller and right while both are larger; return the first node where that stops.

```python reference
class Solution:
    def lowestCommonAncestor(self, root: 'TreeNode', p: 'TreeNode', q: 'TreeNode') -> 'TreeNode':
        node = root
        while node:
            if p.val < node.val and q.val < node.val:
                node = node.left
            elif p.val > node.val and q.val > node.val:
                node = node.right
            else:
                return node
```

```python brute
class Solution:
    def lowestCommonAncestor(self, root: 'TreeNode', p: 'TreeNode', q: 'TreeNode') -> 'TreeNode':
        def path(target):
            out, node = [], root
            while node:
                out.append(node)
                if target.val == node.val:
                    break
                node = node.left if target.val < node.val else node.right
            return out
        a, b = path(p), path(q)
        common = None
        for x, y in zip(a, b):
            if x is y:
                common = x
        return common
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
    tree = _bst(rng, rng.randint(2, n + 3))
    vals = [v for v in tree if v is not None]
    p, q = rng.sample(vals, 2) if len(vals) > 1 else (vals[0], vals[0])
    return {'root': tree, 'p': p, 'q': q}

def valid(inp):
    vals = [v for v in inp['root'] if v is not None]
    return len(vals) >= 2 and inp['p'] in vals and inp['q'] in vals and len(set(vals)) == len(vals)
```

```json examples
[
  {"input": {"root": [6, 2, 8, 0, 4, 7, 9, null, null, 3, 5], "p": 2, "q": 8}, "output": 6},
  {"input": {"root": [6, 2, 8, 0, 4, 7, 9, null, null, 3, 5], "p": 2, "q": 4}, "output": 2},
  {"input": {"root": [2, 1], "p": 2, "q": 1}, "output": 2}
]
```

```python bug
# returns-root
class Solution:
    def lowestCommonAncestor(self, root: 'TreeNode', p: 'TreeNode', q: 'TreeNode') -> 'TreeNode':
        return root
```

```python bug
# follows-one-node
class Solution:
    def lowestCommonAncestor(self, root: 'TreeNode', p: 'TreeNode', q: 'TreeNode') -> 'TreeNode':
        node = root
        while node:
            if p.val < node.val and node.left:
                node = node.left
            elif p.val > node.val and node.right:
                node = node.right
            else:
                return node
```

```python bug
# wrong-direction
class Solution:
    def lowestCommonAncestor(self, root: 'TreeNode', p: 'TreeNode', q: 'TreeNode') -> 'TreeNode':
        node = root
        while node:
            if p.val > node.val and q.val > node.val and node.left:
                node = node.left
            elif p.val < node.val and q.val < node.val and node.right:
                node = node.right
            else:
                return node
```
