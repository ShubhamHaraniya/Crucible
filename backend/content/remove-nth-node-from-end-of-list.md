---
slug: remove-nth-node-from-end-of-list
title: Remove Nth Node From End of List
pattern: Linked List
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: removeNthFromEnd
  params: [{name: head, type: ListNode}, {name: n, type: int}]
  returns: ListNode
  compare: exact
mistake_tags: [no-dummy-head, gap-off-by-one, counts-from-front]
mistake_families: [edge-input, off-by-one, ordering]
complexity: {time: 'O(sz)', space: 'O(1)'}
---

## summary
Remove the n-th node from the end of a linked list and return the head, ideally in one pass.

## constraints
- 1 ≤ number of nodes (sz) ≤ 30
- 0 ≤ Node.val ≤ 100
- 1 ≤ n ≤ sz

## pattern
Two pointers with a fixed gap, plus a dummy head. When the leading pointer reaches the end, the trailing one sits just before the node to remove.

## key_insight
Start both pointers at a placeholder node and move the leader n + 1 steps first. The placeholder makes removing the real head work like any other removal.

## invariant
Exactly n nodes lie strictly between the two pointers. Executable: the result equals the list without its (len − n)-th node.

## approach
1. dummy.next = head; lead = trail = dummy.
2. Move lead n + 1 steps.
3. Move both until lead is None; then trail.next = trail.next.next. Return dummy.next.

Time O(len), space O(1).

## edge_cases
- Removing the head (n = len).
- One node: the result is empty.
- Removing the last node (n = 1).

## mistakes
- no-dummy-head: no placeholder node, so removing the head breaks.
- gap-off-by-one: moving the leader n steps instead of n + 1, removing the wrong node.
- counts-from-front: removing the n-th node from the start.

## related
- reverse-linked-list
- linked-list-cycle

## hint_seeds
- L1: Two pointers a fixed distance apart can find "n from the end" in one pass.
- L2: On the smallest failing input, where are your two pointers when the leader stops?
- L3: Check the size of the gap and what happens when the node to remove is the head.
- L4: Start both pointers at a placeholder in front of head, move the leader n + 1 steps, then move both until the leader is past the end, and unlink the node after the trailer.

```python reference
class Solution:
    def removeNthFromEnd(self, head: Optional[ListNode], n: int) -> Optional[ListNode]:
        dummy = ListNode(0, head)
        lead = trail = dummy
        for _ in range(n + 1):
            lead = lead.next
        while lead:
            lead, trail = lead.next, trail.next
        trail.next = trail.next.next
        return dummy.next
```

```python brute
class Solution:
    def removeNthFromEnd(self, head: Optional[ListNode], n: int) -> Optional[ListNode]:
        vals = []
        while head:
            vals.append(head.val)
            head = head.next
        del vals[len(vals) - n]
        dummy = tail = ListNode()
        for v in vals:
            tail.next = ListNode(v)
            tail = tail.next
        return dummy.next
```

```python generators
def gen_any(rng, n):
    vals = [rng.randint(1, 9) for _ in range(rng.randint(1, n + 1))]
    return {'head': vals, 'n': rng.randint(1, len(vals))}

def gen_head(rng, n):
    vals = list(range(1, rng.randint(1, 4) + 1))
    return {'head': vals, 'n': len(vals)}

def valid(inp):
    h, n = inp['head'], inp['n']
    return isinstance(h, list) and 1 <= len(h) <= 30 and 1 <= n <= len(h)
```

```json examples
[
  {"input": {"head": [1, 2, 3, 4, 5], "n": 2}, "output": [1, 2, 3, 5]},
  {"input": {"head": [1], "n": 1}, "output": []},
  {"input": {"head": [1, 2], "n": 1}, "output": [1]}
]
```

```python bug
# no-dummy-head
class Solution:
    def removeNthFromEnd(self, head: Optional[ListNode], n: int) -> Optional[ListNode]:
        lead = trail = head
        for _ in range(n):
            lead = lead.next
        while lead and lead.next:
            lead, trail = lead.next, trail.next
        if trail.next:
            trail.next = trail.next.next
        return head
```

```python bug
# gap-off-by-one
class Solution:
    def removeNthFromEnd(self, head: Optional[ListNode], n: int) -> Optional[ListNode]:
        dummy = ListNode(0, head)
        lead = trail = dummy
        for _ in range(n):
            lead = lead.next
        while lead and lead.next:
            lead, trail = lead.next, trail.next
        if trail.next and trail is not dummy:
            trail.next = trail.next.next
        elif trail is dummy:
            return head.next if n == 1 else head
        return dummy.next
```

```python bug
# counts-from-front
class Solution:
    def removeNthFromEnd(self, head: Optional[ListNode], n: int) -> Optional[ListNode]:
        dummy = ListNode(0, head)
        node = dummy
        for _ in range(n - 1):
            node = node.next
        node.next = node.next.next
        return dummy.next
```
