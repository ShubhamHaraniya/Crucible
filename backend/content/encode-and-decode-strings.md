---
slug: encode-and-decode-strings
title: Encode and Decode Strings
pattern: Arrays & Hashing
difficulty: Medium
lists: [nc75, nc150]
schema:
  kind: codec
  class: Codec
  encode: encode
  decode: decode
  param: strs
  type: 'List[str]'
  compare: exact
starter: |
  class Codec:
      def encode(self, strs: List[str]) -> str:
          pass

      def decode(self, s: str) -> List[str]:
          pass
mistake_tags: [delimiter-inside-string, empty-list-ambiguous, length-prefix-unterminated]
mistake_families: [encoding, encoding, encoding]
complexity: {time: 'O(total length)', space: 'O(total length)'}
---

## summary
Turn a list of strings into one string, and turn that string back into exactly the same list. The strings may contain any character, including your separator.

## constraints
- 0 ≤ strs.length ≤ 200
- 0 ≤ strs[i].length ≤ 200
- Strings may contain any ASCII character

## pattern
Arrays & hashing (string encoding). The decoder must know where each string ends without guessing.

## key_insight
Write each string's length before it, followed by a marker: `5#hello`. The decoder reads digits up to the marker, then takes exactly that many characters, so nothing inside a string can confuse it.

## invariant
After decoding k strings, the read position sits exactly at the start of string k + 1's length header. Executable: decode(encode(strs)) == strs for every list.

## approach
1. encode: for each string, append `str(len(s)) + '#' + s`.
2. decode: read digits until '#', parse the length n, take the next n characters, repeat.

Time O(total length) both ways.

## edge_cases
- An empty list and a list holding one empty string must decode differently.
- Strings containing '#', digits or commas.
- Very long strings (lengths with several digits).

## mistakes
- delimiter-inside-string: joining with a separator such as ',' breaks as soon as a string contains it.
- empty-list-ambiguous: joining with a separator makes [] and [""] encode to the same thing.
- length-prefix-unterminated: writing the length with no end marker, so a string that starts with a digit is misread.

## related
- group-anagrams
- serialize-and-deserialize-binary-tree

## hint_seeds
- L1: Any character can appear in the strings. How can the decoder know where one ends without relying on a separator?
- L2: Encode and decode the smallest failing list by hand. Which character does the decoder misread?
- L3: Your encoding loses information: two different lists can produce the same string.
- L4: Prefix each string with its length and a fixed marker, and have the decoder read exactly that many characters.

```python reference
class Codec:
    def encode(self, strs: List[str]) -> str:
        return ''.join(f'{len(s)}#{s}' for s in strs)

    def decode(self, s: str) -> List[str]:
        out, i = [], 0
        while i < len(s):
            j = s.index('#', i)
            n = int(s[i:j])
            out.append(s[j + 1:j + 1 + n])
            i = j + 1 + n
        return out
```

```python brute
import json

class Codec:
    def encode(self, strs: List[str]) -> str:
        return json.dumps(strs)

    def decode(self, s: str) -> List[str]:
        return json.loads(s)
```

```python generators
def gen_tricky(rng, n):
    pool = ['', '#', '1#', ',', 'a,b', '12', '3#abc', 'x', ' ']
    return {'strs': [rng.choice(pool) for _ in range(rng.randint(0, n))]}

def gen_random(rng, n):
    chars = 'ab#,0123 '
    return {'strs': [''.join(rng.choice(chars) for _ in range(rng.randint(0, 6))) for _ in range(rng.randint(0, n))]}

def valid(inp):
    strs = inp['strs']
    return isinstance(strs, list) and len(strs) <= 200 and all(isinstance(x, str) and len(x) <= 200 for x in strs)
```

```json examples
[
  {"input": {"strs": ["neet", "code", "love", "you"]}, "output": ["neet", "code", "love", "you"]},
  {"input": {"strs": ["we", "say", ":", "yes"]}, "output": ["we", "say", ":", "yes"]}
]
```

```json edge
[
  {"input": {"strs": []}, "output": []},
  {"input": {"strs": [""]}, "output": [""]},
  {"input": {"strs": ["a,b", "#", "12"]}, "output": ["a,b", "#", "12"]}
]
```

```python bug
# delimiter-inside-string
class Codec:
    def encode(self, strs: List[str]) -> str:
        return ','.join(strs) if strs else ''

    def decode(self, s: str) -> List[str]:
        return s.split(',') if s else []
```

```python bug
# empty-list-ambiguous
class Codec:
    def encode(self, strs: List[str]) -> str:
        return '\x00'.join(strs)

    def decode(self, s: str) -> List[str]:
        return s.split('\x00')
```

```python bug
# length-prefix-unterminated
class Codec:
    def encode(self, strs: List[str]) -> str:
        return ''.join(f'{len(s)}{s}' for s in strs)

    def decode(self, s: str) -> List[str]:
        out, i = [], 0
        while i < len(s):
            j = i
            while j < len(s) and s[j].isdigit():
                j += 1
            n = int(s[i:j])
            out.append(s[j:j + n])
            i = j + n
        return out
```
