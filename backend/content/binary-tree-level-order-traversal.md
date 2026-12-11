---
slug: binary-tree-level-order-traversal
title: Binary Tree Level Order Traversal
pattern: Trees
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: levelOrder
  params: [{name: root, type: TreeNode}]
  returns: 'List[List[int]]'
  compare: exact
mistake_tags: [no-level-split, right-before-left, trailing-empty-level]
mistake_families: [wrong-output, ordering, edge-input]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Return the values of a binary tree level by level, left to right, as a list of lists.

## constraints
- 0 ≤ number of nodes ≤ 2000
- -1000 ≤ Node.val ≤ 1000

## pattern
Breadth-first search with a queue, processed one whole level at a time.

## key_insight
Take exactly the nodes currently in the queue as one level; their children form the next level.

## invariant
At the start of each round, the queue holds exactly one level, left to right. Executable: len(result) equals the depth and each level is in left-to-right order.

## approach
1. queue = [root] if root else [].
2. While queue: record the values of the current queue, then replace it with all children (left before right).

Time O(n).

## edge_cases
- Empty tree: [].
- A chain.
- Missing left children.

## related
- binary-tree-right-side-view
- maximum-depth-of-binary-tree

## mistakes
- no-level-split: putting every value in one list instead of one list per level.
- right-before-left: queueing the right child before the left, so each level comes out reversed.
- trailing-empty-level: appending an empty list for the level below the leaves.

## hint_seeds
- L1: How can you tell where one level ends and the next begins in a queue?
- L2: Write the levels of the smallest failing tree by hand and compare them with your output.
- L3: Check how you split levels, the order children are added, and when you stop.
- L4: Process the queue one level at a time: record that level's values, then queue every child, left before right; stop when the queue is empty.

```python reference
class Solution:
    def levelOrder(self, root: Optional[TreeNode]) -> List[List[int]]:
        out, level = [], [root] if root else []
        while level:
            out.append([n.val for n in level])
            level = [c for n in level for c in (n.left, n.right) if c]
        return out
```

```python brute
class Solution:
    def levelOrder(self, root: Optional[TreeNode]) -> List[List[int]]:
        out = []
        def dfs(n, d):
            if n is None:
                return
            if d == len(out):
                out.append([])
            out[d].append(n.val)
            dfs(n.left, d + 1)
            dfs(n.right, d + 1)
        dfs(root, 0)
        return out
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
    return {'root': _tree(rng, rng.randint(0, n + 2))}

def valid(inp):
    return isinstance(inp['root'], list) and len(inp['root']) <= 200
```

```json examples
[
  {"input": {"root": [3, 9, 20, null, null, 15, 7]}, "output": [[3], [9, 20], [15, 7]]},
  {"input": {"root": [1]}, "output": [[1]]},
  {"input": {"root": []}, "output": []}
]
```

```python bug
# no-level-split
class Solution:
    def levelOrder(self, root: Optional[TreeNode]) -> List[List[int]]:
        out, q = [], [root] if root else []
        while q:
            n = q.pop(0)
            out.append(n.val)
            q += [c for c in (n.left, n.right) if c]
        return [out] if out else []
```

```python bug
# right-before-left
class Solution:
    def levelOrder(self, root: Optional[TreeNode]) -> List[List[int]]:
        out, level = [], [root] if root else []
        while level:
            out.append([n.val for n in level])
            level = [c for n in level for c in (n.right, n.left) if c]
        return out
```

```python bug
# trailing-empty-level
class Solution:
    def levelOrder(self, root: Optional[TreeNode]) -> List[List[int]]:
        out, level = [], [root] if root else []
        while True:
            out.append([n.val for n in level])
            if not level:
                break
            level = [c for n in level for c in (n.left, n.right) if c]
        return out if root else []
```
