---
slug: serialize-and-deserialize-binary-tree
title: Serialize and Deserialize Binary Tree
pattern: Trees
difficulty: Hard
lists: [nc75, nc150]
schema:
  kind: codec
  class: Codec
  encode: serialize
  decode: deserialize
  param: root
  type: TreeNode
  compare: exact
mistake_tags: [drops-null-markers, single-digit-parse, returns-non-string]
mistake_families: [encoding, encoding, wrong-output]
starter: |
  class Codec:
      def serialize(self, root: Optional[TreeNode]) -> str:
          pass

      def deserialize(self, data: str) -> Optional[TreeNode]:
          pass
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Design serialize (tree → string) and deserialize (string → tree) so that deserialize(serialize(root)) rebuilds the same tree.

## constraints
- 0 ≤ number of nodes ≤ 10^4
- -1000 ≤ Node.val ≤ 1000
- Any string format works if it round-trips

## pattern
Tree traversal with explicit null markers.

## key_insight
A preorder walk that writes a marker for every missing child pins down the shape uniquely; reading tokens back in the same order rebuilds it.

## invariant
Tokens are consumed in exactly the order they were written. Executable: the round trip returns an identical tree.

## approach
1. serialize: preorder, writing "#" for None, joined with ",".
2. deserialize: split on ",", then rebuild recursively, consuming one token per call.

Time O(n).

## edge_cases
- Empty tree.
- Negative and multi-digit values.
- Skewed trees.

## related
- encode-and-decode-strings
- construct-binary-tree-from-preorder-and-inorder-traversal

## mistakes
- drops-null-markers: writing values without markers for missing children, so different shapes encode the same way.
- single-digit-parse: reading the string one character at a time, which breaks on negative or multi-digit values.
- returns-non-string: returning a list from serialize instead of a string.

## hint_seeds
- L1: What must the string record so that two trees with the same values but different shapes encode differently?
- L2: Serialize the smallest failing tree with your code and read it back by hand. Where does it go wrong?
- L3: Check the null markers, how tokens are split, and the type serialize returns.
- L4: Write a preorder walk with a marker for every empty child, comma-separated; rebuild by reading tokens in the same order.

```python reference
class Codec:
    def serialize(self, root):
        out = []
        def walk(n):
            if n is None:
                out.append('#')
                return
            out.append(str(n.val))
            walk(n.left)
            walk(n.right)
        walk(root)
        return ','.join(out)

    def deserialize(self, data):
        tokens = iter(data.split(','))
        def build():
            t = next(tokens)
            if t == '#':
                return None
            n = TreeNode(int(t))
            n.left = build()
            n.right = build()
            return n
        return build()
```

```python brute
import json

class Codec:
    def serialize(self, root):
        out, q = [], [root]
        while q:
            n = q.pop(0)
            out.append(None if n is None else n.val)
            if n:
                q += [n.left, n.right]
        return json.dumps(out)

    def deserialize(self, data):
        vals = json.loads(data)
        if not vals or vals[0] is None:
            return None
        root = TreeNode(vals[0])
        q, i = [root], 1
        while q:
            n = q.pop(0)
            for side in ('left', 'right'):
                if vals[i] is not None:
                    child = TreeNode(vals[i])
                    setattr(n, side, child)
                    q.append(child)
                i += 1
        return root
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
    return {'root': _tree(rng, rng.randint(0, n + 2), -15, 15)}

def valid(inp):
    return isinstance(inp['root'], list) and len(inp['root']) <= 300
```

```json examples
[
  {"input": {"root": [1, 2, 3, null, null, 4, 5]}, "output": [1, 2, 3, null, null, 4, 5]},
  {"input": {"root": []}, "output": []}
]
```

```python bug
# drops-null-markers
class Codec:
    def serialize(self, root):
        out = []
        def walk(n):
            if n:
                out.append(str(n.val))
                walk(n.left)
                walk(n.right)
        walk(root)
        return ','.join(out)

    def deserialize(self, data):
        if not data:
            return None
        vals = [int(x) for x in data.split(',')]
        root = TreeNode(vals[0])
        for v in vals[1:]:
            n = root
            while True:
                if n.left is None:
                    n.left = TreeNode(v)
                    break
                n = n.left
        return root
```

```python bug
# single-digit-parse
class Codec:
    def serialize(self, root):
        out = []
        def walk(n):
            if n is None:
                out.append('#')
                return
            out.append(str(n.val))
            walk(n.left)
            walk(n.right)
        walk(root)
        return ''.join(out)

    def deserialize(self, data):
        tokens = iter(data)
        def build():
            t = next(tokens)
            if t == '#':
                return None
            if t == '-':
                t = '-' + next(tokens)
            n = TreeNode(int(t))
            n.left = build()
            n.right = build()
            return n
        return build()
```

```python bug
# returns-non-string
class Codec:
    def serialize(self, root):
        out = []
        def walk(n):
            if n is None:
                out.append('#')
                return
            out.append(str(n.val))
            walk(n.left)
            walk(n.right)
        walk(root)
        return out

    def deserialize(self, data):
        tokens = iter(data)
        def build():
            t = next(tokens)
            if t == '#':
                return None
            n = TreeNode(int(t))
            n.left = build()
            n.right = build()
            return n
        return build()
```
