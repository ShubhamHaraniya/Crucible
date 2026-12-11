---
slug: merge-k-sorted-lists
title: Merge k Sorted Lists
pattern: Linked List
difficulty: Hard
lists: [nc75, nc150]
schema:
  fn: mergeKLists
  params: [{name: lists, type: 'List[ListNode]'}]
  returns: ListNode
  compare: exact
mistake_tags: [heap-ties-crash, merges-first-two-only, empty-list-crash]
mistake_families: [wrong-comparison, incomplete-work, edge-input]
complexity: {time: 'O(N log k)', space: 'O(k)'}
---

## summary
Merge k sorted linked lists into one sorted list and return its head.

## constraints
- 0 ≤ k ≤ 10^4
- 0 ≤ nodes per list ≤ 500
- Each list is sorted ascending
- Total nodes ≤ 10^4

## pattern
Heap (priority queue) of the current heads. The smallest head across all lists is always at the top.

## key_insight
Push (value, index, node) so that ties on value are broken by an integer, never by comparing nodes. Pop the smallest, attach it, push its successor.

## invariant
The heap holds exactly one node from every non-empty list: the smallest not yet attached. Executable: the result is sorted and holds every node.

## approach
1. Push (head.val, i, head) for every non-empty list.
2. Pop the smallest, attach it, push its next if any.
3. Return dummy.next.

Time O(N log k) for N nodes.

## edge_cases
- No lists, or only empty lists.
- Equal values across lists.
- One list.

## mistakes
- heap-ties-crash: pushing (val, node), so equal values make Python compare ListNode objects and crash.
- merges-first-two-only: merging just the first two lists.
- empty-list-crash: pushing None heads and reading .val from them.

## related
- merge-two-sorted-lists
- kth-largest-element-in-an-array

## hint_seeds
- L1: Among all current heads, which one comes next? What structure gives you the smallest quickly?
- L2: Merge the smallest failing input by hand. Which node goes missing, or where does your code crash?
- L3: Check what you push into the heap and how ties and empty lists are handled.
- L4: Push (value, list index, node) for each non-empty head, pop the smallest, attach it, and push its next node.

```python reference
class Solution:
    def mergeKLists(self, lists: List[Optional[ListNode]]) -> Optional[ListNode]:
        heap = [(node.val, i, node) for i, node in enumerate(lists) if node]
        heapify(heap)
        dummy = tail = ListNode()
        while heap:
            _, i, node = heappop(heap)
            tail.next = tail = node
            if node.next:
                heappush(heap, (node.next.val, i, node.next))
        return dummy.next
```

```python brute
class Solution:
    def mergeKLists(self, lists: List[Optional[ListNode]]) -> Optional[ListNode]:
        vals = []
        for node in lists:
            while node:
                vals.append(node.val)
                node = node.next
        dummy = tail = ListNode()
        for v in sorted(vals):
            tail.next = ListNode(v)
            tail = tail.next
        return dummy.next
```

```python generators
def gen_lists(rng, n):
    return {'lists': [sorted(rng.randint(0, 5) for _ in range(rng.randint(0, 4))) for _ in range(rng.randint(0, n // 2 + 2))]}

def gen_ties(rng, n):
    return {'lists': [[1, 1], [1], sorted(rng.randint(0, 2) for _ in range(rng.randint(0, 3)))]}

def valid(inp):
    ls = inp['lists']
    return isinstance(ls, list) and len(ls) <= 100 and all(isinstance(x, list) and x == sorted(x) for x in ls)
```

```json examples
[
  {"input": {"lists": [[1, 4, 5], [1, 3, 4], [2, 6]]}, "output": [1, 1, 2, 3, 4, 4, 5, 6]},
  {"input": {"lists": []}, "output": []},
  {"input": {"lists": [[]]}, "output": []}
]
```

```python bug
# heap-ties-crash
class Solution:
    def mergeKLists(self, lists: List[Optional[ListNode]]) -> Optional[ListNode]:
        heap = [(node.val, node) for node in lists if node]
        heapify(heap)
        dummy = tail = ListNode()
        while heap:
            _, node = heappop(heap)
            tail.next = tail = node
            if node.next:
                heappush(heap, (node.next.val, node.next))
        return dummy.next
```

```python bug
# merges-first-two-only
class Solution:
    def mergeKLists(self, lists: List[Optional[ListNode]]) -> Optional[ListNode]:
        a = lists[0] if lists else None
        b = lists[1] if len(lists) > 1 else None
        dummy = tail = ListNode()
        while a and b:
            if a.val <= b.val:
                tail.next, a = a, a.next
            else:
                tail.next, b = b, b.next
            tail = tail.next
        tail.next = a or b
        return dummy.next
```

```python bug
# empty-list-crash
class Solution:
    def mergeKLists(self, lists: List[Optional[ListNode]]) -> Optional[ListNode]:
        heap = [(node.val, i, node) for i, node in enumerate(lists)]
        heapify(heap)
        dummy = tail = ListNode()
        while heap:
            _, i, node = heappop(heap)
            tail.next = tail = node
            if node.next:
                heappush(heap, (node.next.val, i, node.next))
        return dummy.next
```
