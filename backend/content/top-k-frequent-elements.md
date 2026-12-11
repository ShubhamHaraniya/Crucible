---
slug: top-k-frequent-elements
title: Top K Frequent Elements
pattern: Arrays & Hashing
difficulty: Medium
lists: [nc75, nc150]
schema:
  fn: topKFrequent
  params: [{name: nums, type: 'List[int]'}, {name: k, type: int}]
  returns: List[int]
  compare: unordered
mistake_tags: [sorted-ascending, returns-counts, bucket-off-by-one]
mistake_families: [ordering, wrong-output, off-by-one]
complexity: {time: 'O(n)', space: 'O(n)'}
---

## summary
Given a list of integers and k, return the k values that appear most often, in any order. The answer is guaranteed to be unique.

## constraints
- 1 ≤ nums.length ≤ 10^5
- 1 ≤ k ≤ number of distinct values
- The top k set is unique

## pattern
Arrays & hashing with bucket sort. A count can never exceed the length of the list, so values can be dropped into buckets indexed by count and read back from the highest bucket down.

## key_insight
Counting is easy; the speed-up comes from not sorting by count. Bucket i holds every value that appears exactly i times, with i running from 0 to len(nums).

## invariant
Every value sits in exactly one bucket, the one equal to its count, and the answer is collected from the highest bucket down. Executable: `sum(len(b) for b in buckets) == len(set(nums))`.

## approach
1. Count each value.
2. Make len(nums) + 1 empty buckets and put each value in bucket[count].
3. Walk the buckets from the end, collecting values until you have k.

Time O(n), space O(n). A heap of size k gives O(n log k).

## edge_cases
- Every element is the same value: its count equals len(nums), the last bucket.
- k equals the number of distinct values.
- Negative values.

## mistakes
- sorted-ascending: sorting by count but taking the first k, which are the least frequent.
- returns-counts: returning how often values appear instead of the values themselves.
- bucket-off-by-one: making only len(nums) buckets, so a value that appears len(nums) times has nowhere to go.

## related
- group-anagrams
- kth-largest-element-in-an-array

## hint_seeds
- L1: A value can appear at most len(nums) times. How could that bound replace sorting?
- L2: Try nums = [1, 1] with k = 1. Which bucket should 1 go into, and does it exist?
- L3: Check which end of your sorted order you take from, and what you return: the value or its count.
- L4: Count values, place each value in a bucket indexed by its count (len(nums) + 1 buckets), and collect from the highest bucket down.

```python reference
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        count = Counter(nums)
        buckets = [[] for _ in range(len(nums) + 1)]
        for value, c in count.items():
            buckets[c].append(value)
        out = []
        for c in range(len(buckets) - 1, 0, -1):
            for value in buckets[c]:
                out.append(value)
                if len(out) == k:
                    return out
        return out
```

```python brute
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        count = Counter(nums)
        return [v for v, _ in sorted(count.items(), key=lambda kv: -kv[1])[:k]]
```

```python generators
def _from_counts(rng, counts):
    nums = [v for v, c in counts.items() for _ in range(c)]
    rng.shuffle(nums)
    return nums

def gen_distinct_counts(rng, n):
    values = rng.sample(range(-20, 20), rng.randint(1, min(6, n + 1)))
    counts = dict(zip(values, rng.sample(range(1, 2 * len(values) + 2), len(values))))
    return {'nums': _from_counts(rng, counts), 'k': rng.randint(1, len(values))}

def gen_single_value(rng, n):
    return {'nums': [rng.randint(-5, 5)] * rng.randint(1, n + 1), 'k': 1}

def gen_k_all(rng, n):
    values = rng.sample(range(0, 9), rng.randint(1, 4))
    return {'nums': _from_counts(rng, {v: rng.randint(1, 3) for v in values}), 'k': len(values)}

def valid(inp):
    nums, k = inp['nums'], inp['k']
    if not (isinstance(nums, list) and 1 <= len(nums) <= 100000 and isinstance(k, int)):
        return False
    counts = sorted(Counter(nums).values(), reverse=True)
    if not 1 <= k <= len(counts):
        return False
    return k == len(counts) or counts[k - 1] != counts[k]
```

```json examples
[
  {"input": {"nums": [1, 1, 1, 2, 2, 3], "k": 2}, "output": [1, 2]},
  {"input": {"nums": [1], "k": 1}, "output": [1]}
]
```

```json edge
[
  {"input": {"nums": [4, 4], "k": 1}, "output": [4]},
  {"input": {"nums": [-1, -1, 2], "k": 2}, "output": [-1, 2]}
]
```

```python bug
# sorted-ascending
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        count = Counter(nums)
        return [v for v, _ in sorted(count.items(), key=lambda kv: kv[1])[:k]]
```

```python bug
# returns-counts
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        return [c for _, c in Counter(nums).most_common(k)]
```

```python bug
# bucket-off-by-one
class Solution:
    def topKFrequent(self, nums: List[int], k: int) -> List[int]:
        count = Counter(nums)
        buckets = [[] for _ in range(len(nums))]
        for value, c in count.items():
            buckets[c].append(value)
        out = []
        for c in range(len(buckets) - 1, 0, -1):
            for value in buckets[c]:
                out.append(value)
                if len(out) == k:
                    return out
        return out
```

```python invariants
def returns_counts(steps, inp, result):
    """The answer lists values that appear in nums, not their counts."""
    return all(v in inp['nums'] for v in result)

def sorted_ascending(steps, inp, result):
    """Every returned value is at least as frequent as every value left out."""
    cnt = Counter(inp['nums'])
    left_out = [cnt[v] for v in cnt if v not in result]
    return min(cnt[v] for v in result) >= max(left_out, default=0)
```
