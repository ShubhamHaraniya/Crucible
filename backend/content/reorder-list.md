---
slug: reorder-list
title: Reorder List
pattern: Linked List
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: reorderList
  params: [{name: head, type: ListNode}]
  returns: None
  inplace: head
  compare: exact
mistake_tags: [half-not-cut, merge-order-swapped, second-half-not-reversed]
mistake_families: [state-update, ordering, incomplete-work]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Rearrange a linked list in place to the order first, last, second, second-to-last, and so on. Return nothing.

## constraints
- 1 ≤ number of nodes ≤ 5·10^4
- 1 ≤ Node.val ≤ 1000
- Change links, not values

## pattern
Linked list in three steps: find the middle, reverse the second half, then weave the two halves together.

## key_insight
The second half, reversed, gives last, second-to-last, … in order. Cutting the list at the middle first is what stops a loop from forming.

## invariant
After the cut, the first half ends with next = None and the two halves together hold every node once. Executable: the result has the same nodes and alternates from the front and the back.

## approach
1. slow/fast pointers find the middle; second = slow.next; slow.next = None.
2. Reverse second.
3. Alternate: one node from the first half, one from the reversed second half.

Time O(n), space O(1).

## edge_cases
- One or two nodes: unchanged.
- Odd and even lengths.

## mistakes
- half-not-cut: forgetting slow.next = None, which leaves a loop in the list.
- merge-order-swapped: starting the weave with the second half.
- second-half-not-reversed: weaving the second half in its original order.

## related
- reverse-linked-list
- merge-two-sorted-lists

## hint_seeds
- L1: The order last, second-to-last, … is a reversed list. Which part should you reverse?
- L2: Draw the smallest failing input's nodes after each of your steps. Where does the order go wrong?
- L3: Check where the first half ends, whether the second half is reversed, and which half the weave starts with.
- L4: Find the middle, cut the list there, reverse the second half, and alternate nodes starting from the first half.

```python reference
class Solution:
    def reorderList(self, head: Optional[ListNode]) -> None:
        if not head:
            return
        slow = fast = head
        while fast.next and fast.next.next:
            slow, fast = slow.next, fast.next.next
        second, slow.next = slow.next, None
        prev = None
        while second:
            second.next, prev, second = prev, second, second.next
        first, second = head, prev
        while second:
            a, b = first.next, second.next
            first.next, second.next = second, a
            first, second = a, b
```

```python brute
class Solution:
    def reorderList(self, head: Optional[ListNode]) -> None:
        nodes = []
        while head:
            nodes.append(head)
            head = head.next
        i, j, order = 0, len(nodes) - 1, []
        while i <= j:
            order.append(nodes[i])
            if i != j:
                order.append(nodes[j])
            i, j = i + 1, j - 1
        for a, b in zip(order, order[1:]):
            a.next = b
        if order:
            order[-1].next = None
```

```python generators
def gen_list(rng, n):
    return {'head': list(range(1, rng.randint(1, n + 2) + 1))}

def gen_values(rng, n):
    return {'head': [rng.randint(0, 9) for _ in range(rng.randint(1, n + 2))]}

def valid(inp):
    h = inp['head']
    return isinstance(h, list) and 1 <= len(h) <= 50000
```

```json examples
[
  {"input": {"head": [1, 2, 3, 4]}, "output": [1, 4, 2, 3]},
  {"input": {"head": [1, 2, 3, 4, 5]}, "output": [1, 5, 2, 4, 3]}
]
```

```python bug
# half-not-cut
class Solution:
    def reorderList(self, head: Optional[ListNode]) -> None:
        if not head:
            return
        slow = fast = head
        while fast.next and fast.next.next:
            slow, fast = slow.next, fast.next.next
        second = slow.next
        prev = None
        while second:
            second.next, prev, second = prev, second, second.next
        first, second = head, prev
        while second:
            a, b = first.next, second.next
            first.next, second.next = second, a
            first, second = a, b
```

```python bug
# merge-order-swapped
class Solution:
    def reorderList(self, head: Optional[ListNode]) -> None:
        vals = []
        node = head
        while node:
            vals.append(node.val)
            node = node.next
        i, j, order = 0, len(vals) - 1, []
        while i <= j:
            if i != j:
                order.append(vals[j])
            order.append(vals[i])
            i, j = i + 1, j - 1
        node = head
        for v in order:
            node.val = v
            node = node.next
```

```python bug
# second-half-not-reversed
class Solution:
    def reorderList(self, head: Optional[ListNode]) -> None:
        if not head:
            return
        slow = fast = head
        while fast.next and fast.next.next:
            slow, fast = slow.next, fast.next.next
        second, slow.next = slow.next, None
        first = head
        while second:
            a, b = first.next, second.next
            first.next, second.next = second, a
            first, second = a, b
```
