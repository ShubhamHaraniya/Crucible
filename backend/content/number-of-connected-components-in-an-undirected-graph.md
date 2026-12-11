---
slug: number-of-connected-components-in-an-undirected-graph
title: Number of Connected Components in an Undirected Graph
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: countComponents
  params: [{name: n, type: int}, {name: edges, type: 'List[List[int]]'}]
  returns: int
  compare: exact
mistake_tags: [n-minus-edges, union-without-find, directed-edges]
mistake_families: [graph-structure, state-update, graph-structure]
complexity: {time: 'O(n + E)', space: 'O(n)'}
---

## summary
Given n nodes labelled 0..n−1 and undirected edges, return the number of connected components.

## constraints
- 1 ≤ n ≤ 2000
- 1 ≤ edges.length ≤ 5000
- No repeated edges

## pattern
Union-find or graph traversal.

## key_insight
Start with n components; every edge that joins two different components reduces the count by one. Edges inside one component change nothing.

## invariant
count equals the number of distinct roots. Executable: the answer matches a BFS component count.

## approach
1. parent = list(range(n)); count = n.
2. For each edge: ra, rb = find(a), find(b); if different, link them and count −= 1.
3. Return count.

Time ~O(n + E).

## edge_cases
- No edges (n components).
- Edges that form a cycle.
- Edges listed as [b, a] where a is the larger label.

## related
- graph-valid-tree
- number-of-islands

## mistakes
- n-minus-edges: returning n − len(edges), which is wrong whenever an edge closes a cycle.
- union-without-find: setting parent[a] = b without finding roots, so earlier links are overwritten.
- directed-edges: following edges in one direction only.

## hint_seeds
- L1: When does adding an edge reduce the number of components, and when does it not?
- L2: Draw the smallest failing graph and count its components by hand.
- L3: Check how you merge two nodes and whether you look up roots before linking.
- L4: Union-find: start with n, and for each edge whose endpoints have different roots, link the roots and subtract one.

```python reference
class Solution:
    def countComponents(self, n: int, edges: List[List[int]]) -> int:
        parent = list(range(n))
        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        count = n
        for a, b in edges:
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[ra] = rb
                count -= 1
        return count
```

```python brute
class Solution:
    def countComponents(self, n: int, edges: List[List[int]]) -> int:
        adj = {i: [] for i in range(n)}
        for a, b in edges:
            adj[a].append(b); adj[b].append(a)
        seen, count = set(), 0
        for s in range(n):
            if s in seen:
                continue
            count += 1
            stack = [s]; seen.add(s)
            while stack:
                for v in adj[stack.pop()]:
                    if v not in seen:
                        seen.add(v); stack.append(v)
        return count
```

```python generators
def _edges(rng, n, directed=False, max_extra=None):
    pairs = [(a, b) for a in range(n) for b in range(n) if a != b and (directed or a < b)]
    rng.shuffle(pairs)
    return [list(p) for p in pairs[:rng.randint(0, min(len(pairs), max_extra if max_extra is not None else n + 1))]]

def gen_graph(rng, n):
    k = rng.randint(1, 7)
    return {'n': k, 'edges': _edges(rng, k, max_extra=k)}

def valid(inp):
    k, e = inp['n'], inp['edges']
    return 1 <= k <= 2000 and all(0 <= a < k and 0 <= b < k and a != b for a, b in e) and len({frozenset(x) for x in e}) == len(e)
```

```json examples
[
  {"input": {"n": 5, "edges": [[0, 1], [1, 2], [3, 4]]}, "output": 2},
  {"input": {"n": 5, "edges": [[0, 1], [1, 2], [2, 3], [3, 4]]}, "output": 1}
]
```

```python bug
# n-minus-edges
class Solution:
    def countComponents(self, n: int, edges: List[List[int]]) -> int:
        return n - len(edges)
```

```python bug
# union-without-find
class Solution:
    def countComponents(self, n: int, edges: List[List[int]]) -> int:
        parent = list(range(n))
        for a, b in edges:
            parent[a] = b
        def find(x):
            while parent[x] != x:
                x = parent[x]
            return x
        return len({find(i) for i in range(n)})
```

```python bug
# directed-edges
class Solution:
    def countComponents(self, n: int, edges: List[List[int]]) -> int:
        adj = {i: [] for i in range(n)}
        for a, b in edges:
            adj[a].append(b)
        seen, count = set(), 0
        for s in range(n):
            if s in seen:
                continue
            count += 1
            stack = [s]; seen.add(s)
            while stack:
                for v in adj[stack.pop()]:
                    if v not in seen:
                        seen.add(v); stack.append(v)
        return count
```
