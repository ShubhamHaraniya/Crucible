---
slug: reverse-linked-list
title: Reverse Linked List
pattern: Linked List
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: reverseList
  params: [{name: head, type: ListNode}]
  returns: ListNode
  compare: exact
mistake_tags: [returns-old-head, next-lost-before-saved, cycle-left-at-tail]
mistake_families: [wrong-output, state-update, state-update]
complexity: {time: 'O(n)', space: 'O(1)'}
---

## summary
Given the head of a singly linked list, reverse the links and return the new head.

## constraints
- 0 ≤ number of nodes ≤ 5000
- -5000 ≤ Node.val ≤ 5000

## pattern
Linked list, pointer rewiring. Walk the list once and turn each node's next pointer around.

## key_insight
Save the next node before overwriting `cur.next`; once the pointer is turned around, the rest of the list is unreachable.

## invariant
`prev` is the head of the already-reversed part and `cur` is the head of the untouched part; together they hold every node exactly once. Executable: `len(list(prev)) + len(list(cur)) == n` at each step.

## approach
1. Set prev = None and cur = head.
2. While cur exists: save nxt = cur.next, set cur.next = prev, then move prev = cur and cur = nxt.
3. Return prev.

Time O(n), space O(1). The recursive version uses O(n) stack.

## edge_cases
- Empty list: return None.
- One node: return it unchanged.
- Two nodes: the old head must end with next = None.

## mistakes
- returns-old-head: returning head instead of prev, which gives a one-node list.
- next-lost-before-saved: overwriting cur.next before saving it, so the walk stops after one node.
- cycle-left-at-tail: in the recursive version, forgetting head.next = None, which leaves a two-node cycle at the end.

## related
- reverse-nodes-in-k-group
- merge-two-sorted-lists
- reorder-list

## hint_seeds
- L1: You need three references while walking: where you came from, where you are, and where you go next.
- L2: Reverse [1, 2]. After your loop, what does node 1 point to, and what do you return?
- L3: Your code loses the rest of the list, returns the wrong node, or leaves the old head pointing back into the list.
- L4: Save next, point the current node back at the previous one, then step forward; return the last node you visited.

```python reference
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        prev, cur = None, head
        while cur:
            nxt = cur.next
            cur.next = prev
            prev, cur = cur, nxt
        return prev
```

```python brute
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        values = []
        while head:
            values.append(head.val)
            head = head.next
        dummy = tail = ListNode()
        for v in reversed(values):
            tail.next = ListNode(v)
            tail = tail.next
        return dummy.next
```

```python generators
def gen_short(rng, n):
    return {'head': [rng.randint(-9, 9) for _ in range(rng.randint(0, 3))]}

def gen_random(rng, n):
    return {'head': [rng.randint(-5000, 5000) for _ in range(rng.randint(0, n + 2))]}

def gen_repeats(rng, n):
    return {'head': [rng.choice([0, 1]) for _ in range(rng.randint(1, n + 1))]}

def valid(inp):
    h = inp['head']
    return isinstance(h, list) and len(h) <= 5000 and all(isinstance(x, int) and -5000 <= x <= 5000 for x in h)
```

```json examples
[
  {"input": {"head": [1, 2, 3, 4, 5]}, "output": [5, 4, 3, 2, 1]},
  {"input": {"head": [1, 2]}, "output": [2, 1]},
  {"input": {"head": []}, "output": []}
]
```

```json edge
[
  {"input": {"head": [7]}, "output": [7]},
  {"input": {"head": [1, 1, 2]}, "output": [2, 1, 1]}
]
```

```python bug
# returns-old-head
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        prev, cur = None, head
        while cur:
            nxt = cur.next
            cur.next = prev
            prev, cur = cur, nxt
        return head
```

```python bug
# next-lost-before-saved
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        prev, cur = None, head
        while cur:
            cur.next = prev
            prev = cur
            cur = cur.next
        return prev
```

```python bug
# cycle-left-at-tail
class Solution:
    def reverseList(self, head: Optional[ListNode]) -> Optional[ListNode]:
        if head is None or head.next is None:
            return head
        new_head = self.reverseList(head.next)
        head.next.next = head
        return new_head
```

```python invariants
def returns_old_head(steps, inp, result):
    """The reversed list keeps every node."""
    return len(result) == len(inp['head'])
```
