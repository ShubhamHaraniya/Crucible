---
slug: merge-two-sorted-lists
title: Merge Two Sorted Lists
pattern: Linked List
difficulty: Easy
lists: [nc75, nc150]
schema:
  fn: mergeTwoLists
  params: [{name: list1, type: ListNode}, {name: list2, type: ListNode}]
  returns: ListNode
  compare: exact
mistake_tags: [drops-remainder, takes-larger-first, returns-dummy]
mistake_families: [incomplete-work, wrong-comparison, wrong-output]
complexity: {time: 'O(n + m)', space: 'O(1)'}
---

## summary
Splice two sorted linked lists into one sorted list and return its head.

## constraints
- 0 ≤ nodes in each list ≤ 50
- -100 ≤ Node.val ≤ 100
- Both lists are sorted non-decreasing

## pattern
Linked list with a dummy head. A placeholder node in front of the result removes every special case for the first node.

## key_insight
Repeatedly attach the smaller of the two current heads. When one list runs out, the rest of the other is already sorted: attach it whole.

## invariant
`tail` is the last node of a sorted list holding every node taken so far, and each taken node is ≤ both current heads. Executable: the result is sorted and has len(list1) + len(list2) nodes.

## approach
1. dummy = tail = ListNode().
2. While both lists remain, attach the smaller head and advance it.
3. Attach whichever list remains; return dummy.next.

Time O(n + m), space O(1).

## edge_cases
- One or both lists empty.
- Equal values across the lists.
- One list entirely smaller than the other.

## mistakes
- drops-remainder: forgetting to attach what is left of the longer list.
- takes-larger-first: comparing the wrong way, so the larger head is attached first.
- returns-dummy: returning the placeholder node instead of dummy.next.

## related
- merge-k-sorted-lists
- reorder-list

## hint_seeds
- L1: A placeholder node in front of the result makes attaching the first node like attaching any other.
- L2: Merge the smallest failing input by hand. Which node is missing or out of order in your result?
- L3: Check what happens after one list runs out, and which node you return.
- L4: Attach the smaller head to a tail pointer until one list ends, attach the rest of the other, and return the node after the placeholder.

```python reference
class Solution:
    def mergeTwoLists(self, list1: Optional[ListNode], list2: Optional[ListNode]) -> Optional[ListNode]:
        dummy = tail = ListNode()
        while list1 and list2:
            if list1.val <= list2.val:
                tail.next, list1 = list1, list1.next
            else:
                tail.next, list2 = list2, list2.next
            tail = tail.next
        tail.next = list1 or list2
        return dummy.next
```

```python brute
class Solution:
    def mergeTwoLists(self, list1: Optional[ListNode], list2: Optional[ListNode]) -> Optional[ListNode]:
        vals = []
        for node in (list1, list2):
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
def gen_sorted(rng, n):
    return {'list1': sorted(rng.randint(-5, 5) for _ in range(rng.randint(0, n))),
            'list2': sorted(rng.randint(-5, 5) for _ in range(rng.randint(0, n)))}

def gen_uneven(rng, n):
    return {'list1': sorted(rng.randint(0, 3) for _ in range(rng.randint(0, 2))),
            'list2': sorted(rng.randint(0, 9) for _ in range(rng.randint(0, n + 2)))}

def valid(inp):
    a, b = inp['list1'], inp['list2']
    return all(isinstance(x, list) and len(x) <= 50 and x == sorted(x) for x in (a, b))
```

```json examples
[
  {"input": {"list1": [1, 2, 4], "list2": [1, 3, 4]}, "output": [1, 1, 2, 3, 4, 4]},
  {"input": {"list1": [], "list2": []}, "output": []},
  {"input": {"list1": [], "list2": [0]}, "output": [0]}
]
```

```python bug
# drops-remainder
class Solution:
    def mergeTwoLists(self, list1: Optional[ListNode], list2: Optional[ListNode]) -> Optional[ListNode]:
        dummy = tail = ListNode()
        while list1 and list2:
            if list1.val <= list2.val:
                tail.next, list1 = list1, list1.next
            else:
                tail.next, list2 = list2, list2.next
            tail = tail.next
        tail.next = None
        return dummy.next
```

```python bug
# takes-larger-first
class Solution:
    def mergeTwoLists(self, list1: Optional[ListNode], list2: Optional[ListNode]) -> Optional[ListNode]:
        dummy = tail = ListNode()
        while list1 and list2:
            if list1.val >= list2.val:
                tail.next, list1 = list1, list1.next
            else:
                tail.next, list2 = list2, list2.next
            tail = tail.next
        tail.next = list1 or list2
        return dummy.next
```

```python bug
# returns-dummy
class Solution:
    def mergeTwoLists(self, list1: Optional[ListNode], list2: Optional[ListNode]) -> Optional[ListNode]:
        dummy = tail = ListNode()
        while list1 and list2:
            if list1.val <= list2.val:
                tail.next, list1 = list1, list1.next
            else:
                tail.next, list2 = list2, list2.next
            tail = tail.next
        tail.next = list1 or list2
        return dummy
```
