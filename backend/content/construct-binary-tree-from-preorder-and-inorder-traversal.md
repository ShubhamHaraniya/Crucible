---
slug: construct-binary-tree-from-preorder-and-inorder-traversal
title: Construct Binary Tree from Preorder and Inorder Traversal
pattern: Trees
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: buildTree
  params: [{name: preorder, type: 'List[int]'}, {name: inorder, type: 'List[int]'}]
  returns: TreeNode
  compare: exact
mistake_tags: [split-off-by-one, swapped-subtrees, wrong-root]
mistake_families: [off-by-one, state-update, ordering]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given the preorder and inorder traversals of a tree with distinct values, rebuild the tree and return its root.

## constraints
- 1 ≤ preorder.length ≤ 3000
- inorder.length == preorder.length
- All values are distinct
- Both lists describe the same tree

## pattern
Divide and conquer on traversals.

## key_insight
preorder[0] is the root; its position in inorder splits the values into the left and right subtrees, and the left part's size tells how much of preorder belongs to the left.

## invariant
Each call receives the preorder and inorder of exactly one subtree. Executable: the rebuilt tree's traversals equal the inputs.

## approach
1. root = preorder[0]; mid = inorder.index(root).
2. left = build(preorder[1:mid + 1], inorder[:mid]).
3. right = build(preorder[mid + 1:], inorder[mid + 1:]).

Time O(n²) as written, O(n) with an index map.

## edge_cases
- One node.
- A chain that only goes left or only right.
- Negative values.

## related
- serialize-and-deserialize-binary-tree
- binary-tree-level-order-traversal

## mistakes
- split-off-by-one: taking one too many preorder values for the left subtree.
- swapped-subtrees: building the right subtree from the left part and vice versa.
- wrong-root: taking the root from the end of preorder instead of the start.

## hint_seeds
- L1: Which traversal tells you the root, and which tells you what goes left and right of it?
- L2: Rebuild the smallest failing tree by hand from its two lists. Where does your split differ?
- L3: Check which value you pick as root and how many preorder values you hand to the left subtree.
- L4: Root = first preorder value; split inorder at the root; the left subtree gets the next mid preorder values and the left part of inorder; the rest goes right.

```python reference
class Solution:
    def buildTree(self, preorder: List[int], inorder: List[int]) -> Optional[TreeNode]:
        if not preorder:
            return None
        root = TreeNode(preorder[0])
        mid = inorder.index(preorder[0])
        root.left = self.buildTree(preorder[1:mid + 1], inorder[:mid])
        root.right = self.buildTree(preorder[mid + 1:], inorder[mid + 1:])
        return root
```

```python brute
class Solution:
    def buildTree(self, preorder: List[int], inorder: List[int]) -> Optional[TreeNode]:
        pos = {v: i for i, v in enumerate(inorder)}
        it = iter(preorder)
        def build(lo, hi):
            if lo > hi:
                return None
            v = next(it)
            node = TreeNode(v)
            node.left = build(lo, pos[v] - 1)
            node.right = build(pos[v] + 1, hi)
            return node
        return build(0, len(inorder) - 1)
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

def _orders(level):
    if not level:
        return [], []
    nodes = [[v, None, None] if v is not None else None for v in level]
    kids = iter(nodes[1:])
    for node in nodes:
        if node is None:
            continue
        node[1] = next(kids, None)
        node[2] = next(kids, None)
    pre, ino = [], []
    def walk(n):
        if n:
            pre.append(n[0])
            walk(n[1])
            ino.append(n[0])
            walk(n[2])
    walk(nodes[0])
    return pre, ino

def _distinct_tree(rng, n):
    shape = _tree(rng, n)
    vals = iter(rng.sample(range(-20, 20), sum(v is not None for v in shape)))
    return [next(vals) if v is not None else None for v in shape]

def gen_tree(rng, n):
    pre, ino = _orders(_distinct_tree(rng, rng.randint(1, n + 2)))
    return {'preorder': pre, 'inorder': ino}

def valid(inp):
    pre, ino = inp['preorder'], inp['inorder']
    return 1 <= len(pre) == len(ino) <= 3000 and sorted(pre) == sorted(ino) and len(set(pre)) == len(pre)
```

```json examples
[
  {"input": {"preorder": [3, 9, 20, 15, 7], "inorder": [9, 3, 15, 20, 7]}, "output": [3, 9, 20, null, null, 15, 7]},
  {"input": {"preorder": [-1], "inorder": [-1]}, "output": [-1]}
]
```

```python bug
# split-off-by-one
class Solution:
    def buildTree(self, preorder: List[int], inorder: List[int]) -> Optional[TreeNode]:
        if not preorder or not inorder:
            return None
        root = TreeNode(preorder[0])
        mid = inorder.index(preorder[0])
        root.left = self.buildTree(preorder[1:mid + 2], inorder[:mid])
        root.right = self.buildTree(preorder[mid + 2:], inorder[mid + 1:])
        return root
```

```python bug
# swapped-subtrees
class Solution:
    def buildTree(self, preorder: List[int], inorder: List[int]) -> Optional[TreeNode]:
        if not preorder:
            return None
        root = TreeNode(preorder[0])
        mid = inorder.index(preorder[0])
        root.right = self.buildTree(preorder[1:mid + 1], inorder[:mid])
        root.left = self.buildTree(preorder[mid + 1:], inorder[mid + 1:])
        return root
```

```python bug
# wrong-root
class Solution:
    def buildTree(self, preorder: List[int], inorder: List[int]) -> Optional[TreeNode]:
        if not preorder:
            return None
        root = TreeNode(preorder[-1])
        mid = inorder.index(preorder[-1])
        root.left = self.buildTree(preorder[:mid], inorder[:mid])
        root.right = self.buildTree(preorder[mid:-1], inorder[mid + 1:])
        return root
```
