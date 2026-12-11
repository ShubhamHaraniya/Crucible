---
slug: graph-valid-tree
title: Graph Valid Tree
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: validTree
  params: [{name: n, type: int}, {name: edges, type: 'List[List[int]]'}]
  returns: bool
  compare: exact
mistake_tags: [edge-count-only, ignores-connectivity, ignores-cycles]
mistake_families: [wrong-model, graph-structure, graph-structure]
complexity: {time: 'O(n + E)', space: 'O(n)'}
---

## summary
Given n nodes labelled 0..n−1 and a list of undirected edges, return True if they form a valid tree: connected with no cycles.

## constraints
- 1 ≤ n ≤ 2000
- 0 ≤ edges.length ≤ 5000
- No self-loops or repeated edges

## pattern
Union-find or graph traversal.

## key_insight
A graph is a tree exactly when it has n − 1 edges and is connected (equivalently, n − 1 edges and no cycle).

## invariant
Each union merges two different components; a union inside one component means a cycle. Executable: the answer equals (connected and acyclic) by brute force.

## approach
1. If len(edges) != n − 1: return False.
2. Union-find over edges; if two endpoints already share a root, return False.
3. Return True.

Time ~O(n).

## edge_cases
- n = 1 with no edges (a tree).
- n − 1 edges but a cycle plus an isolated node.
- Disconnected forest.

## related
- number-of-connected-components-in-an-undirected-graph
- redundant-connection

## mistakes
- edge-count-only: only checking that there are n − 1 edges.
- ignores-connectivity: checking for cycles but not that every node is connected.
- ignores-cycles: checking that every node is reachable but not that there is no cycle.

## hint_seeds
- L1: What two properties make a graph a tree? Which of them does your code check?
- L2: Draw the smallest failing graph. Is it connected? Does it have a cycle?
- L3: Check the edge count, how you detect cycles, and whether you confirm every node is connected.
- L4: Return False unless there are exactly n − 1 edges; then union the endpoints of each edge and return False if any edge joins two nodes already connected.

```python reference
class Solution:
    def validTree(self, n: int, edges: List[List[int]]) -> bool:
        if len(edges) != n - 1:
            return False
        parent = list(range(n))
        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        for a, b in edges:
            ra, rb = find(a), find(b)
            if ra == rb:
                return False
            parent[ra] = rb
        return True
```

```python brute
class Solution:
    def validTree(self, n: int, edges: List[List[int]]) -> bool:
        adj = {i: set() for i in range(n)}
        for a, b in edges:
            adj[a].add(b); adj[b].add(a)
        seen, stack = {0}, [0]
        while stack:
            for v in adj[stack.pop()]:
                if v not in seen:
                    seen.add(v); stack.append(v)
        return len(seen) == n and len(edges) == n - 1
```

```python generators
def _edges(rng, n, directed=False, max_extra=None):
    pairs = [(a, b) for a in range(n) for b in range(n) if a != b and (directed or a < b)]
    rng.shuffle(pairs)
    return [list(p) for p in pairs[:rng.randint(0, min(len(pairs), max_extra if max_extra is not None else n + 1))]]

def gen_graph(rng, n):
    k = rng.randint(1, 6)
    return {'n': k, 'edges': _edges(rng, k, max_extra=k)}

def gen_tree(rng, n):
    k = rng.randint(1, 6)
    edges = [[rng.randint(0, v - 1), v] for v in range(1, k)]
    if edges and rng.random() < 0.5:
        edges.pop(rng.randrange(len(edges)))
        a, b = rng.sample(range(k), 2)
        if [a, b] not in edges and [b, a] not in edges:
            edges.append([a, b])
    return {'n': k, 'edges': edges}

def valid(inp):
    k, e = inp['n'], inp['edges']
    return 1 <= k <= 2000 and all(0 <= a < k and 0 <= b < k and a != b for a, b in e) and len({frozenset(x) for x in e}) == len(e)
```

```json examples
[
  {"input": {"n": 5, "edges": [[0, 1], [0, 2], [0, 3], [1, 4]]}, "output": true},
  {"input": {"n": 5, "edges": [[0, 1], [1, 2], [2, 3], [1, 3], [1, 4]]}, "output": false}
]
```

```python bug
# edge-count-only
class Solution:
    def validTree(self, n: int, edges: List[List[int]]) -> bool:
        return len(edges) == n - 1
```

```python bug
# ignores-connectivity
class Solution:
    def validTree(self, n: int, edges: List[List[int]]) -> bool:
        parent = list(range(n))
        def find(x):
            while parent[x] != x:
                x = parent[x]
            return x
        for a, b in edges:
            ra, rb = find(a), find(b)
            if ra == rb:
                return False
            parent[ra] = rb
        return True
```

```python bug
# ignores-cycles
class Solution:
    def validTree(self, n: int, edges: List[List[int]]) -> bool:
        adj = {i: [] for i in range(n)}
        for a, b in edges:
            adj[a].append(b); adj[b].append(a)
        seen, stack = {0}, [0]
        while stack:
            for v in adj[stack.pop()]:
                if v not in seen:
                    seen.add(v); stack.append(v)
        return len(seen) == n
```
