---
slug: clone-graph
title: Clone Graph
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: cloneGraph
  params: [{name: node, type: GraphNode}]
  returns: GraphNode
  compare: exact
mistake_tags: [returns-original, one-level-copy, drops-back-edges]
mistake_families: [wrong-output, incomplete-work, graph-structure]
starter: |
  """
  class Node:
      def __init__(self, val = 0, neighbors = None):
          self.val = val
          self.neighbors = neighbors if neighbors is not None else []
  """

  class Solution:
      def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
          pass
complexity: {time: 'O(V + E)', space: 'O(V)'}
---

## summary
Given a node of a connected undirected graph (adjacency list, values 1..n), return a deep copy: new nodes with the same values and edges.

## constraints
- 0 ≤ number of nodes ≤ 100
- Values are 1..n and unique
- No repeated edges or self-loops; the graph is connected

## pattern
Graph traversal with an old → new map.

## key_insight
Keep a map from each original node to its copy. Create a copy the first time you see a node, and use the map for every edge, including edges back to nodes already copied.

## invariant
Every original node reached has exactly one copy in the map, and copy.neighbors lists the copies of node.neighbors in order. Executable: the copy has the same adjacency list and shares no nodes with the input.

## approach
1. If node is None return None.
2. copies = {node: Node(node.val)}; BFS.
3. For each neighbour: create its copy if new (and enqueue it); append copies[nb] to copies[cur].neighbors.

Time O(V + E).

## edge_cases
- Empty graph.
- One node with no neighbours.
- Cycles (every undirected edge is a cycle of length 2).

## related
- course-schedule
- copy-list-with-random-pointer

## mistakes
- returns-original: returning the input node instead of a copy.
- one-level-copy: copying only the start node and its direct neighbours.
- drops-back-edges: linking a neighbour only the first time it is discovered, which drops edges to nodes already copied.

## hint_seeds
- L1: A deep copy needs one new node per old node. How do you find the copy of a node you have already met?
- L2: Draw the smallest failing graph and your copy side by side. Which edge or node is missing or shared?
- L3: Check whether you return new nodes, how far you copy, and whether every edge is added, not just edges to new nodes.
- L4: BFS with a dict from original to copy: create the copy when a node is first seen, and for every edge append the neighbour's copy, new or not.

```python reference
class Solution:
    def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
        if node is None:
            return None
        copies = {node: Node(node.val)}
        queue = collections.deque([node])
        while queue:
            cur = queue.popleft()
            for nb in cur.neighbors:
                if nb not in copies:
                    copies[nb] = Node(nb.val)
                    queue.append(nb)
                copies[cur].neighbors.append(copies[nb])
        return copies[node]
```

```python brute
class Solution:
    def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
        if node is None:
            return None
        seen, stack = {}, [node]
        while stack:
            n = stack.pop()
            if n.val not in seen:
                seen[n.val] = n
                stack.extend(n.neighbors)
        made = {v: Node(v) for v in seen}
        for v, n in seen.items():
            made[v].neighbors = [made[nb.val] for nb in n.neighbors]
        return made[node.val]
```

```python generators
def gen_graph(rng, n):
    k = rng.randint(1, n + 2)
    edges = set()
    for v in range(2, k + 1):
        edges.add((rng.randint(1, v - 1), v))
    for _ in range(rng.randint(0, k)):
        a, b = rng.sample(range(1, k + 1), 2) if k > 1 else (1, 1)
        if a != b:
            edges.add((min(a, b), max(a, b)))
    adj = [[] for _ in range(k)]
    for a, b in edges:
        adj[a - 1].append(b)
        adj[b - 1].append(a)
    for row in adj:
        rng.shuffle(row)
    return {'node': adj}

def valid(inp):
    adj = inp['node']
    n = len(adj)
    if n == 0:
        return True
    if any(v == i + 1 or not 1 <= v <= n for i, row in enumerate(adj) for v in row):
        return False
    if any(len(set(row)) != len(row) for row in adj):
        return False
    if any((i + 1) not in adj[v - 1] for i, row in enumerate(adj) for v in row):
        return False
    seen, stack = {1}, [1]
    while stack:
        for v in adj[stack.pop() - 1]:
            if v not in seen:
                seen.add(v); stack.append(v)
    return len(seen) == n
```

```json examples
[
  {"input": {"node": [[2, 4], [1, 3], [2, 4], [1, 3]]}, "output": [[2, 4], [1, 3], [2, 4], [1, 3]]},
  {"input": {"node": [[]]}, "output": [[]]},
  {"input": {"node": []}, "output": []}
]
```

```python bug
# returns-original
class Solution:
    def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
        return node
```

```python bug
# one-level-copy
class Solution:
    def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
        if node is None:
            return None
        copy = Node(node.val)
        copy.neighbors = [Node(nb.val) for nb in node.neighbors]
        for c in copy.neighbors:
            c.neighbors = [copy]
        return copy
```

```python bug
# drops-back-edges
class Solution:
    def cloneGraph(self, node: Optional['Node']) -> Optional['Node']:
        if node is None:
            return None
        copies = {node: Node(node.val)}
        queue = collections.deque([node])
        while queue:
            cur = queue.popleft()
            for nb in cur.neighbors:
                if nb not in copies:
                    copies[nb] = Node(nb.val)
                    copies[cur].neighbors.append(copies[nb])
                    copies[nb].neighbors.append(copies[cur])
                    queue.append(nb)
        return copies[node]
```
