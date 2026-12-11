---
slug: linked-list-cycle
title: Linked List Cycle
pattern: Linked List
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: hasCycle
  params: [{name: head, type: CycleList}]
  returns: bool
  compare: exact
mistake_tags: [same-speed-pointers, missing-null-check, compares-values]
mistake_families: [state-update, edge-input, wrong-comparison]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Return True if following next pointers from head ever revisits a node. The input's pos says where the tail links back (−1 means no cycle).

## constraints
- 0 ≤ number of nodes ≤ 10^4
- -10^5 ≤ Node.val ≤ 10^5
- pos is -1 or a valid index (it is not passed to your function)
- Aim for O(1) memory

## pattern
Fast and slow pointers (Floyd). If there is a loop, a pointer moving two steps catches one moving one step.

## key_insight
Compare nodes, not values, and give the pointers different speeds. Without a loop, the fast pointer simply reaches the end.

## invariant
Inside a loop, the gap between fast and slow shrinks by one each step, so they must meet. Executable: the answer is True exactly when a node is visited twice.

## approach
1. slow = fast = head.
2. While fast and fast.next: slow moves one, fast moves two; if they are the same node, return True.
3. Return False.

Time O(n), space O(1).

## edge_cases
- Empty list.
- One node pointing to itself.
- Repeated values with no loop.

## mistakes
- same-speed-pointers: moving both pointers one step, so they are always equal.
- missing-null-check: reading fast.next without checking fast first, which crashes on an empty list.
- compares-values: comparing node values, so duplicates look like a loop.

## related
- find-the-duplicate-number
- reorder-list

## hint_seeds
- L1: Two runners on a circular track: what happens if one is faster?
- L2: Walk your pointers through the smallest failing input. When do they first compare equal, and should they?
- L3: Check the speeds, what you compare, and when you stop.
- L4: Move one pointer by one and the other by two, compare the nodes themselves, and stop when the fast pointer reaches the end.

```python reference
class Solution:
    def hasCycle(self, head: Optional[ListNode]) -> bool:
        slow = fast = head
        while fast and fast.next:
            slow, fast = slow.next, fast.next.next
            if slow is fast:
                return True
        return False
```

```python brute
class Solution:
    def hasCycle(self, head: Optional[ListNode]) -> bool:
        seen = set()
        while head:
            if id(head) in seen:
                return True
            seen.add(id(head))
            head = head.next
        return False
```

```python generators
def gen_any(rng, n):
    vals = [rng.randint(0, 3) for _ in range(rng.randint(0, n + 1))]
    pos = rng.randint(-1, len(vals) - 1) if vals else -1
    return {'head': {'vals': vals, 'pos': pos}}

def gen_no_cycle(rng, n):
    return {'head': {'vals': [rng.choice([1, 1, 2]) for _ in range(rng.randint(0, n + 1))], 'pos': -1}}

def valid(inp):
    h = inp['head']
    vals, pos = h['vals'], h['pos']
    return isinstance(vals, list) and len(vals) <= 10000 and -1 <= pos < len(vals)
```

```json examples
[
  {"input": {"head": {"vals": [3, 2, 0, -4], "pos": 1}}, "output": true},
  {"input": {"head": {"vals": [1, 2], "pos": 0}}, "output": true},
  {"input": {"head": {"vals": [1], "pos": -1}}, "output": false}
]
```

```python bug
# same-speed-pointers
class Solution:
    def hasCycle(self, head: Optional[ListNode]) -> bool:
        slow = fast = head
        while fast and fast.next:
            slow, fast = slow.next, fast.next
            if slow is fast:
                return True
        return False
```

```python bug
# missing-null-check
class Solution:
    def hasCycle(self, head: Optional[ListNode]) -> bool:
        slow = fast = head
        while fast.next and fast.next.next:
            slow, fast = slow.next, fast.next.next
            if slow is fast:
                return True
        return False
```

```python bug
# compares-values
class Solution:
    def hasCycle(self, head: Optional[ListNode]) -> bool:
        slow = fast = head
        while fast and fast.next:
            slow, fast = slow.next, fast.next.next
            if slow.val == fast.val:
                return True
        return False
```
