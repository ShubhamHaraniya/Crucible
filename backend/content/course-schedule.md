---
slug: course-schedule
title: Course Schedule
pattern: Graphs
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: canFinish
  params: [{name: numCourses, type: int}, {name: prerequisites, type: 'List[List[int]]'}]
  returns: bool
  compare: exact
mistake_tags: [visited-means-cycle, skips-free-courses, single-root]
mistake_families: [graph-structure, partial-check, partial-check]
complexity: {time: 'O(V + E)', space: 'O(V + E)'}
---

## summary
There are numCourses courses; [a, b] means b must be taken before a. Return True if every course can be finished.

## constraints
- 1 ≤ numCourses ≤ 2000
- 0 ≤ prerequisites.length ≤ 5000
- All pairs are distinct

## pattern
Cycle detection in a directed graph (topological sort).

## key_insight
All courses can be finished exactly when the prerequisite graph has no cycle. Kahn's algorithm takes courses with no remaining prerequisites; if it takes all of them, there is no cycle.

## invariant
indegree[c] counts c's prerequisites not yet taken; the queue holds courses with indegree 0. Executable: the answer is True exactly when some ordering satisfies every pair.

## approach
1. Build adjacency b → a and indegrees.
2. Queue every course with indegree 0; pop, count, and decrement its dependents.
3. Return count == numCourses.

Time O(V + E).

## edge_cases
- No prerequisites.
- A diamond (two paths to the same course) — not a cycle.
- A cycle not reachable from course 0.

## related
- course-schedule-ii
- graph-valid-tree

## mistakes
- visited-means-cycle: treating any already-visited course as a cycle, so a diamond of prerequisites is rejected.
- skips-free-courses: only queueing courses that appear in some prerequisite pair, so courses with no pairs are never counted.
- single-root: only searching from course 0, so cycles elsewhere are missed.

## hint_seeds
- L1: When is it impossible to finish everything? Think about what the prerequisite pairs form.
- L2: Draw the smallest failing graph. Is there really a cycle? Does your search visit every course?
- L3: Check what you count, what you compare it with, and where your search starts.
- L4: Repeatedly take courses whose prerequisites are all done (indegree 0), updating their dependents; the answer is whether you took all numCourses.

```python reference
class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        after = [[] for _ in range(numCourses)]
        indeg = [0] * numCourses
        for a, b in prerequisites:
            after[b].append(a)
            indeg[a] += 1
        queue = collections.deque(i for i in range(numCourses) if indeg[i] == 0)
        done = 0
        while queue:
            c = queue.popleft()
            done += 1
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return done == numCourses
```

```python brute
class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        for order in itertools.permutations(range(numCourses)):
            pos = {c: i for i, c in enumerate(order)}
            if all(pos[b] < pos[a] for a, b in prerequisites):
                return True
        return numCourses == 0
```

```python generators
def _edges(rng, n, directed=False, max_extra=None):
    pairs = [(a, b) for a in range(n) for b in range(n) if a != b and (directed or a < b)]
    rng.shuffle(pairs)
    return [list(p) for p in pairs[:rng.randint(0, min(len(pairs), max_extra if max_extra is not None else n + 1))]]

def gen_graph(rng, n):
    k = rng.randint(1, 5)
    return {'numCourses': k, 'prerequisites': _edges(rng, k, directed=True, max_extra=k + 1)}

def gen_dag(rng, n):
    k = rng.randint(2, 6)
    pairs = [[b, a] for a in range(k) for b in range(a + 1, k) if rng.random() < 0.4]
    return {'numCourses': k, 'prerequisites': pairs}

def valid(inp):
    k, p = inp['numCourses'], inp['prerequisites']
    return 1 <= k <= 7 and all(0 <= a < k and 0 <= b < k and a != b for a, b in p) and len({tuple(x) for x in p}) == len(p)
```

```json examples
[
  {"input": {"numCourses": 2, "prerequisites": [[1, 0]]}, "output": true},
  {"input": {"numCourses": 2, "prerequisites": [[1, 0], [0, 1]]}, "output": false}
]
```

```python bug
# visited-means-cycle
class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        after = [[] for _ in range(numCourses)]
        for a, b in prerequisites:
            after[b].append(a)
        seen = set()
        def dfs(c):
            if c in seen:
                return False
            seen.add(c)
            return all(dfs(n) for n in after[c])
        return all(c in seen or dfs(c) for c in range(numCourses))
```

```python bug
# skips-free-courses
class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        after, indeg = collections.defaultdict(list), collections.Counter()
        for a, b in prerequisites:
            after[b].append(a)
            indeg[a] += 1
            indeg[b] += 0
        queue = collections.deque(c for c in indeg if indeg[c] == 0)
        done = 0
        while queue:
            c = queue.popleft()
            done += 1
            for nxt in after[c]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    queue.append(nxt)
        return done == numCourses
```

```python bug
# single-root
class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        after = [[] for _ in range(numCourses)]
        for a, b in prerequisites:
            after[b].append(a)
        state = [0] * numCourses
        def dfs(c):
            if state[c] == 1:
                return False
            if state[c] == 2:
                return True
            state[c] = 1
            ok = all(dfs(n) for n in after[c])
            state[c] = 2
            return ok
        return dfs(0)
```
