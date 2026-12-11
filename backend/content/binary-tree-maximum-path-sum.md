---
slug: binary-tree-maximum-path-sum
title: Binary Tree Maximum Path Sum
pattern: Trees
difficulty: Hard
lists: [nc75, nc150]
schema:
  fn: maxPathSum
  params: [{name: root, type: TreeNode}]
  returns: int
  compare: exact
mistake_tags: [negative-gain-kept, root-path-only, forks-upward]
mistake_families: [arithmetic, partial-check, graph-structure]
complexity: {time: 'O(n)', space: 'O(h)'}
---

## summary
A path goes from node to node along edges, visiting each at most once, and need not pass through the root. Return the largest sum of values on any non-empty path.

## constraints
- 1 ≤ number of nodes ≤ 3·10^4
- -1000 ≤ Node.val ≤ 1000

## pattern
Tree recursion that returns one thing and records another.

## key_insight
Each node returns its best downward gain (itself plus at most one child, never below 0 from a child) but updates the global best with itself plus both children.

## invariant
gain(node) is the best sum of a path that starts at node and goes down one side. Executable: best equals the brute-force maximum over all paths.

## approach
1. gain(node): left = max(gain(left), 0), right = max(gain(right), 0).
2. best = max(best, node.val + left + right).
3. Return node.val + max(left, right).

Time O(n).

## edge_cases
- All values negative: the answer is the largest single value.
- One node.
- The best path avoids the root.

## related
- diameter-of-binary-tree
- maximum-subarray

## mistakes
- negative-gain-kept: adding a child's gain even when it is negative.
- root-path-only: only measuring paths that pass through the root.
- forks-upward: returning node + left + right to the parent, which makes a path that forks.

## hint_seeds
- L1: A path can bend at one node but cannot fork. What should a node report to its parent, and what should it record for itself?
- L2: Find the best path of the smallest failing tree by hand. Does it go through the root? Does it skip a negative child?
- L3: Check what you add from children and what you return upward.
- L4: Return node.val plus the larger non-negative child gain upward, while recording node.val plus both non-negative child gains as a candidate answer.

```python reference
class Solution:
    def maxPathSum(self, root: Optional[TreeNode]) -> int:
        best = float('-inf')
        def gain(n):
            nonlocal best
            if n is None:
                return 0
            left, right = max(gain(n.left), 0), max(gain(n.right), 0)
            best = max(best, n.val + left + right)
            return n.val + max(left, right)
        gain(root)
        return best
```

```python brute
class Solution:
    def maxPathSum(self, root: Optional[TreeNode]) -> int:
        adj, vals, stack = {}, {}, [(root, None)]
        while stack:
            n, parent = stack.pop()
            vals[id(n)] = n.val
            adj.setdefault(id(n), [])
            if parent is not None:
                adj[id(n)].append(parent)
                adj[parent].append(id(n))
            for c in (n.left, n.right):
                if c:
                    stack.append((c, id(n)))
        best = max(vals.values())
        for start in vals:
            todo = [(start, None, vals[start])]
            while todo:
                u, prev, s = todo.pop()
                best = max(best, s)
                for v in adj[u]:
                    if v != prev:
                        todo.append((v, u, s + vals[v]))
        return best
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

def gen_tree(rng, n):
    return {'root': _tree(rng, rng.randint(1, n + 1), -6, 6)}

def gen_negative(rng, n):
    return {'root': _tree(rng, rng.randint(1, 6), -9, -1)}

def valid(inp):
    return isinstance(inp['root'], list) and 1 <= len(inp['root']) <= 100 and inp['root'][0] is not None
```

```json examples
[
  {"input": {"root": [1, 2, 3]}, "output": 6},
  {"input": {"root": [-10, 9, 20, null, null, 15, 7]}, "output": 42},
  {"input": {"root": [-3]}, "output": -3}
]
```

```python bug
# negative-gain-kept
class Solution:
    def maxPathSum(self, root: Optional[TreeNode]) -> int:
        best = float('-inf')
        def gain(n):
            nonlocal best
            if n is None:
                return 0
            left, right = gain(n.left), gain(n.right)
            best = max(best, n.val + left + right)
            return n.val + max(left, right)
        gain(root)
        return best
```

```python bug
# root-path-only
class Solution:
    def maxPathSum(self, root: Optional[TreeNode]) -> int:
        def gain(n):
            if n is None:
                return 0
            return n.val + max(gain(n.left), gain(n.right), 0)
        return root.val + max(gain(root.left), 0) + max(gain(root.right), 0)
```

```python bug
# forks-upward
class Solution:
    def maxPathSum(self, root: Optional[TreeNode]) -> int:
        best = float('-inf')
        def gain(n):
            nonlocal best
            if n is None:
                return 0
            left, right = max(gain(n.left), 0), max(gain(n.right), 0)
            best = max(best, n.val + left + right)
            return n.val + left + right
        gain(root)
        return best
```
