---
slug: kth-smallest-element-in-a-bst
title: Kth Smallest Element in a BST
pattern: Trees
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: kthSmallest
  params: [{name: root, type: TreeNode}, {name: k, type: int}]
  returns: int
  compare: exact
mistake_tags: [reverse-order, off-by-one, wrong-traversal]
mistake_families: [ordering, off-by-one, ordering]
complexity: {time: 'O(h + k)', space: 'O(h)'}
---

## summary
Return the k-th smallest value (1-indexed) in a binary search tree.

## constraints
- 1 ≤ k ≤ n ≤ 10^4
- 0 ≤ Node.val ≤ 10^4

## pattern
In-order traversal of a BST visits values in sorted order.

## key_insight
Walk in order (left, node, right) and stop at the k-th node visited.

## invariant
Nodes are counted in increasing value order. Executable: the answer equals sorted(values)[k − 1].

## approach
1. Iterative in-order with a stack.
2. Decrement k at each visited node; return when it hits 0.

Time O(h + k).

## edge_cases
- k = 1 (the minimum).
- k = n (the maximum).
- A chain-shaped tree.

## related
- validate-binary-search-tree
- binary-tree-inorder-traversal

## mistakes
- reverse-order: walking right before left, which yields the k-th largest.
- off-by-one: returning the (k + 1)-th value visited.
- wrong-traversal: counting in preorder, which does not visit values in sorted order.

## hint_seeds
- L1: Which traversal of a BST visits values from smallest to largest?
- L2: List the values of the smallest failing tree in sorted order. Which position is k?
- L3: Check the traversal order and exactly when you count a node.
- L4: Do an in-order traversal (left, node, right), count each visited node, and return the value when the count reaches k.

```python reference
class Solution:
    def kthSmallest(self, root: Optional[TreeNode], k: int) -> int:
        stack, node = [], root
        while stack or node:
            while node:
                stack.append(node)
                node = node.left
            node = stack.pop()
            k -= 1
            if k == 0:
                return node.val
            node = node.right
```

```python brute
class Solution:
    def kthSmallest(self, root: Optional[TreeNode], k: int) -> int:
        vals = []
        def walk(n):
            if n:
                vals.append(n.val)
                walk(n.left)
                walk(n.right)
        walk(root)
        return sorted(vals)[k - 1]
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
    count = sum(v is not None for v in tree)
    return {'root': tree, 'k': rng.randint(1, count)}

def valid(inp):
    vals = [v for v in inp['root'] if v is not None]
    return 1 <= len(vals) and 1 <= inp['k'] <= len(vals)
```

```json examples
[
  {"input": {"root": [3, 1, 4, null, 2], "k": 1}, "output": 1},
  {"input": {"root": [5, 3, 6, 2, 4, null, null, 1], "k": 3}, "output": 3}
]
```

```python bug
# reverse-order
class Solution:
    def kthSmallest(self, root: Optional[TreeNode], k: int) -> int:
        stack, node = [], root
        while stack or node:
            while node:
                stack.append(node)
                node = node.right
            node = stack.pop()
            k -= 1
            if k == 0:
                return node.val
            node = node.left
```

```python bug
# off-by-one
class Solution:
    def kthSmallest(self, root: Optional[TreeNode], k: int) -> int:
        vals = []
        def ino(n):
            if n:
                ino(n.left)
                vals.append(n.val)
                ino(n.right)
        ino(root)
        return vals[min(k, len(vals) - 1)]
```

```python bug
# wrong-traversal
class Solution:
    def kthSmallest(self, root: Optional[TreeNode], k: int) -> int:
        vals = []
        def pre(n):
            if n:
                vals.append(n.val)
                pre(n.left)
                pre(n.right)
        pre(root)
        return vals[k - 1]
```
