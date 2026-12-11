---
slug: product-of-array-except-self
title: Product of Array Except Self
pattern: Arrays & Hashing
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: productExceptSelf
  params: [{name: nums, type: 'List[int]'}]
  returns: 'List[int]'
  compare: exact
mistake_tags: [division-breaks-on-zero, missing-suffix-pass, includes-self]
mistake_families: [arithmetic, incomplete-work, state-update]
complexity: {time: 'O(n)', space: 'O(1) extra'}
---

## summary
For each position, return the product of every other number in the list, without using division.

## constraints
- 2 ≤ nums.length ≤ 10^5
- -30 ≤ nums[i] ≤ 30
- Every prefix and suffix product fits in a 32-bit integer
- Do it without division

## pattern
Arrays (prefix and suffix products). Everything to the left times everything to the right is exactly "everything except me".

## key_insight
answer[i] = (product of nums[0..i-1]) × (product of nums[i+1..]). Two passes build both halves, and zeros need no special case.

## invariant
After the left pass, out[i] holds the product of everything before i; after the right pass it also includes everything after i. Executable: out[i] * nums[i] == product(nums) when nums[i] != 0.

## approach
1. Left pass: out[i] = running product of nums before i.
2. Right pass: multiply out[i] by the running product of nums after i.

Time O(n), extra space O(1) besides the output.

## edge_cases
- One zero: only that position gets a non-zero product.
- Two or more zeros: every product is 0.
- Negative numbers.

## mistakes
- division-breaks-on-zero: dividing the total product by nums[i] crashes or goes wrong when a zero appears.
- missing-suffix-pass: building only the left products and forgetting everything to the right.
- includes-self: letting the running product include nums[i] before it is stored.

## related
- trapping-rain-water
- maximum-product-subarray

## hint_seeds
- L1: Split "everything except me" into two parts you can build in passes over the list.
- L2: Work out the answer for the smallest failing input by hand, position by position. Where does your code differ?
- L3: One of your products either divides, misses one side, or counts the element itself.
- L4: Store the product of everything to the left in one pass, then multiply in the product of everything to the right in a second pass.

```python reference
class Solution:
    def productExceptSelf(self, nums: List[int]) -> List[int]:
        out = [1] * len(nums)
        left = 1
        for i in range(len(nums)):
            out[i] = left
            left *= nums[i]
        right = 1
        for i in range(len(nums) - 1, -1, -1):
            out[i] *= right
            right *= nums[i]
        return out
```

```python brute
class Solution:
    def productExceptSelf(self, nums: List[int]) -> List[int]:
        out = []
        for i in range(len(nums)):
            p = 1
            for j, x in enumerate(nums):
                if j != i:
                    p *= x
            out.append(p)
        return out
```

```python generators
def gen_small(rng, n):
    return {'nums': [rng.randint(-3, 3) for _ in range(rng.randint(2, n + 2))]}

def gen_nonzero(rng, n):
    return {'nums': [rng.choice([-2, -1, 1, 2, 3]) for _ in range(rng.randint(2, n + 2))]}

def valid(inp):
    nums = inp['nums']
    return isinstance(nums, list) and 2 <= len(nums) <= 100000 and all(-30 <= x <= 30 for x in nums)
```

```json examples
[
  {"input": {"nums": [1, 2, 3, 4]}, "output": [24, 12, 8, 6]},
  {"input": {"nums": [-1, 1, 0, -3, 3]}, "output": [0, 0, 9, 0, 0]}
]
```

```json edge
[
  {"input": {"nums": [0, 0]}, "output": [0, 0]},
  {"input": {"nums": [2, 3]}, "output": [3, 2]}
]
```

```python bug
# division-breaks-on-zero
class Solution:
    def productExceptSelf(self, nums: List[int]) -> List[int]:
        total = 1
        for x in nums:
            total *= x
        return [total // x for x in nums]
```

```python bug
# missing-suffix-pass
class Solution:
    def productExceptSelf(self, nums: List[int]) -> List[int]:
        out = [1] * len(nums)
        left = 1
        for i in range(len(nums)):
            out[i] = left
            left *= nums[i]
        return out
```

```python bug
# includes-self
class Solution:
    def productExceptSelf(self, nums: List[int]) -> List[int]:
        out = [1] * len(nums)
        left = 1
        for i in range(len(nums)):
            left *= nums[i]
            out[i] = left
        right = 1
        for i in range(len(nums) - 1, -1, -1):
            out[i] *= right
            right *= nums[i]
        return out
```
