"""Crucible harness: one file, two homes.

build.py runs it with CPython to verify packs; the browser worker loads the same file into Pyodide
to run tests, hunt, shrink and trace the user's code. Standard library only, no threads, no signals
(the worker enforces time limits by terminating itself).
"""
import bisect
import collections
import copy
import functools
import heapq
import itertools
import json
import math
import random
import re
import string
import sys
import traceback
from typing import Dict, List, Optional, Set, Tuple

SOLUTION_FILE = '<solution>'


# ---------------------------------------------------------------- LeetCode data structures
class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right


class Node:
    """Graph node (Clone Graph)."""
    def __init__(self, val=0, neighbors=None):
        self.val = val
        self.neighbors = neighbors if neighbors is not None else []


def to_graph(adj):
    """1-indexed adjacency list -> node 1 (None for an empty graph)."""
    if not adj:
        return None
    nodes = [Node(i + 1) for i in range(len(adj))]
    for i, nbrs in enumerate(adj):
        nodes[i].neighbors = [nodes[j - 1] for j in nbrs]
    return nodes[0]


def graph_nodes(node):
    seen, queue = {}, collections.deque([node] if node else [])
    while queue:
        n = queue.popleft()
        if id(n) in seen:
            continue
        seen[id(n)] = n
        queue.extend(n.neighbors)
    return seen


def from_graph(node, originals=None):
    if node is None:
        return []
    nodes = graph_nodes(node)
    if originals and any(i in originals for i in nodes):
        raise ValueError('returned graph shares nodes with the input: it must be a deep copy')
    by_val = {n.val: n for n in nodes.values()}
    return [[nb.val for nb in by_val[v].neighbors] for v in range(1, len(by_val) + 1)]


def to_cycle_list(v):
    """{'vals': [...], 'pos': k}: the tail links back to index k (-1 = no cycle)."""
    head = to_linked(v['vals'])
    if head is not None and v['pos'] >= 0:
        tail, target, i, node = None, None, 0, head
        while node:
            if i == v['pos']:
                target = node
            tail, node, i = node, node.next, i + 1
        tail.next = target
    return head


def to_linked(arr):
    head = None
    for v in reversed(arr or []):
        head = ListNode(v, head)
    return head


def from_linked(node, limit=10_000):
    out = []
    while node is not None:
        if len(out) >= limit:
            raise ValueError('linked list has a cycle or is too long')
        out.append(node.val)
        node = node.next
    return out


def to_tree(arr):
    if not arr or arr[0] is None:
        return None
    root = TreeNode(arr[0])
    queue, i = collections.deque([root]), 1
    while queue and i < len(arr):
        node = queue.popleft()
        for side in ('left', 'right'):
            if i < len(arr) and arr[i] is not None:
                child = TreeNode(arr[i])
                setattr(node, side, child)
                queue.append(child)
            i += 1
    return root


def from_tree(root, limit=10_000):
    out, queue = [], collections.deque([root])
    while queue:
        if len(out) > limit:
            raise ValueError('tree is too large')
        node = queue.popleft()
        if node is None:
            out.append(None)
            continue
        out.append(node.val)
        queue.extend((node.left, node.right))
    while out and out[-1] is None:
        out.pop()
    return out


IN = {
    'ListNode': to_linked,
    'TreeNode': to_tree,
    'List[ListNode]': lambda a: [to_linked(x) for x in a],
    'CycleList': to_cycle_list,
    'GraphNode': to_graph,
}
OUT = {
    'ListNode': from_linked,
    'TreeNode': from_tree,
    'TreeNodeVal': lambda n: None if n is None else n.val,
}


def jsonable(x):
    if isinstance(x, (ListNode,)):
        return from_linked(x)
    if isinstance(x, TreeNode):
        return from_tree(x)
    if isinstance(x, (list, tuple)):
        return [jsonable(v) for v in x]
    if isinstance(x, (set, frozenset)):
        return sorted((jsonable(v) for v in x), key=lambda v: json.dumps(v, sort_keys=True))
    if isinstance(x, dict):
        return {str(k): jsonable(v) for k, v in x.items()}
    if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
        return str(x)
    return x


# ---------------------------------------------------------------- loading and calling code
def _prelude():
    ns = {'__name__': 'solution', 'List': List, 'Optional': Optional, 'Dict': Dict, 'Set': Set, 'Tuple': Tuple,
          'ListNode': ListNode, 'TreeNode': TreeNode, 'Node': Node}
    for mod in (collections, heapq, math, bisect, itertools, functools, string, random):
        ns[mod.__name__] = mod
    ns.update({'defaultdict': collections.defaultdict, 'Counter': collections.Counter,
               'deque': collections.deque, 'OrderedDict': collections.OrderedDict,
               'heappush': heapq.heappush, 'heappop': heapq.heappop, 'heapify': heapq.heapify,
               'inf': math.inf, 'lru_cache': functools.lru_cache, 'cache': functools.cache})
    return ns


def load(code, filename=SOLUTION_FILE):
    ns = _prelude()
    exec(compile(code, filename, 'exec'), ns)
    return ns


def invoke(ns, schema, inp):
    """Call the solution on one input (a dict keyed by parameter name) and return a JSON-able result."""
    if schema.get('kind') == 'design':
        return _invoke_design(ns, schema, inp)
    if schema.get('kind') == 'codec':
        return _invoke_codec(ns, schema, inp)
    params = schema['params']
    args = [IN.get(p['type'], lambda v: v)(copy.deepcopy(inp[p['name']])) for p in params]
    tree = next((a for a, p in zip(args, params) if p['type'] == 'TreeNode'), None)
    for i, p in enumerate(params):  # LCA-style arguments: a value that names a node of the tree argument
        if p['type'] == 'TreeNodeRef':
            args[i] = _find_node(tree, inp[p['name']])
    originals = set()
    if schema.get('returns') == 'GraphNode':
        for a in args:
            if isinstance(a, Node):
                originals |= set(graph_nodes(a))
    result = getattr(ns['Solution'](), schema['fn'])(*args)
    if schema.get('returns') == 'GraphNode':
        return from_graph(result, originals)
    if schema.get('inplace'):
        idx = [p['name'] for p in params].index(schema['inplace'])
        return jsonable(OUT.get(params[idx]['type'], lambda v: v)(args[idx]))
    return jsonable(OUT.get(schema.get('returns'), lambda v: v)(result))


def _find_node(root, val):
    stack = [root]
    while stack:
        n = stack.pop()
        if n is None:
            continue
        if n.val == val:
            return n
        stack += [n.left, n.right]
    raise ValueError(f'no node with value {val}')


def _invoke_codec(ns, schema, inp):
    """Round trip through two separate instances: decode(encode(x)) must give x back."""
    t = schema['type']
    data = IN.get(t, lambda v: v)(copy.deepcopy(inp[schema['param']]))
    encoded = getattr(ns[schema['class']](), schema['encode'])(data)
    if not isinstance(encoded, str):
        raise TypeError(f'{schema["encode"]} must return a str, got {type(encoded).__name__}')
    return jsonable(OUT.get(t, lambda v: v)(getattr(ns[schema['class']](), schema['decode'])(encoded)))


def _invoke_design(ns, schema, inp):
    ops, argv = inp['ops'], copy.deepcopy(inp['args'])
    obj, out = ns[schema['class']](*argv[0]), [None]
    for op, args in zip(ops[1:], argv[1:]):
        out.append(jsonable(getattr(obj, op)(*args)))
    return out


def _canon(v):
    return json.dumps(v, sort_keys=True)


_checkers = {}


def same(schema, got, expected, inp=None):
    mode = schema.get('compare', 'exact')
    if mode == 'checker':  # several answers are right: the pack's check(inp, got) decides
        code = schema['checker']
        if code not in _checkers:
            _checkers[code] = load(code, '<checker>')['check']
        try:
            return bool(_checkers[code](copy.deepcopy(inp), got))
        except Exception:
            return False
    if mode == 'float':
        return isinstance(got, (int, float)) and abs(got - expected) <= 1e-5
    if mode == 'unordered':
        return isinstance(got, list) and sorted(map(_canon, got)) == sorted(map(_canon, expected))
    if mode == 'unordered_nested':
        if not isinstance(got, list) or not all(isinstance(g, list) for g in got):
            return False
        norm = lambda xs: sorted(_canon(sorted(map(_canon, x))) for x in xs)
        return norm(got) == norm(expected)
    return got == expected


def _error_text(exc):
    """'ValueError: ... (line 7)', pointing at the user's own line when there is one."""
    line = None
    for frame in traceback.extract_tb(exc.__traceback__):
        if frame.filename == SOLUTION_FILE:
            line = frame.lineno
    text = f'{type(exc).__name__}: {exc}'
    return f'{text} (line {line})' if line else text


# ---------------------------------------------------------------- running tests
def run_tests(code, schema, tests, stop_at_first=False):
    """Returns {'verdict', 'passed', 'total', 'results', 'first_fail'}; never raises."""
    try:
        ns = load(code)
    except Exception as exc:  # SyntaxError and friends
        return {'verdict': 'runtime_error', 'passed': 0, 'total': len(tests), 'results': [],
                'first_fail': None, 'error': _error_text(exc)}
    results, passed, first = [], 0, None
    for i, t in enumerate(tests):
        try:
            got = invoke(ns, schema, t['input'])
            ok = same(schema, got, t['output'], t['input'])
            res = {'i': i, 'ok': ok, 'got': got}
        except Exception as exc:
            ok, res = False, {'i': i, 'ok': False, 'error': _error_text(exc)}
        results.append(res)
        if ok:
            passed += 1
        elif first is None:
            first = {**res, 'input': t['input'], 'expected': t['output']}
            if stop_at_first:
                break
    if passed == len(tests) and len(results) == len(tests):
        verdict = 'accepted'
    else:
        verdict = 'runtime_error' if first and 'error' in first else 'wrong_answer'
    return {'verdict': verdict, 'passed': passed, 'total': len(tests), 'results': results, 'first_fail': first}


# ---------------------------------------------------------------- generators
def load_generators(gen_code):
    ns = load(gen_code, '<generators>')
    arms = {k: v for k, v in ns.items() if k.startswith('gen_') and callable(v)}
    if not arms:
        raise ValueError('generators must define at least one gen_* function')
    return arms, ns.get('valid', lambda inp: True)


def size_of(v):
    if isinstance(v, (list, tuple, str)):
        return len(v) + sum(size_of(x) for x in v if isinstance(x, (list, tuple, int)) and not isinstance(x, bool))
    if isinstance(v, dict):
        return sum(size_of(x) for x in v.values())
    if isinstance(v, bool) or v is None:
        return 0
    if isinstance(v, int):
        return abs(v).bit_length()
    return 1


# ---------------------------------------------------------------- hunting
def _outcome(ns, schema, inp):
    try:
        return ('ok', invoke(ns, schema, inp))
    except Exception as exc:
        return ('error', _error_text(exc))


def probe(code, schema, inputs):
    """Outcomes of one program on fixed inputs: ['ok', value] or ['error', 'ExceptionType'].
    Code that does not load matches no planted bug: every outcome is that error."""
    try:
        ns = load(code)
    except Exception as exc:
        return [['error', _error_text(exc).split(':')[0]] for _ in inputs]
    out = []
    for inp in inputs:
        kind, val = _outcome(ns, schema, inp)
        out.append([kind, val if kind == 'ok' else val.split(':')[0]])
    return out


def fingerprint_match(schema, probes, outcomes, bugs):
    """Mistake tag whose planted bug behaves exactly like the user's code on every probe, else None."""
    def same_outcome(a, b, inp):
        if a[0] != b[0]:
            return False
        if a[0] == 'error' or schema.get('compare') == 'checker':  # a checker accepts many outputs: compare exactly
            return a[1] == b[1]
        return same(schema, a[1], b[1], inp)
    for tag, expected in bugs.items():
        if len(expected) == len(outcomes) and all(same_outcome(u, e, i) for u, e, i in zip(outcomes, expected, probes)):
            return tag
    return None


_TOK = re.compile(r'\w+|[^\w\s]')


def leak_at(text, reference, allow='', n=8):
    """Where text starts sharing a run of n tokens with the reference (the hint leak rule), or -1.
    Runs that also appear in `allow` (the learner's own code, the starter signature) are not a leak:
    quoting what they already wrote gives nothing away."""
    grams = lambda toks: {tuple(toks[i:i + n]) for i in range(len(toks) - n + 1)}
    bad = grams(_TOK.findall(reference)) - grams(_TOK.findall(allow or ''))
    if not bad:
        return -1
    spans = [(m.group(), m.start()) for m in _TOK.finditer(text)]
    toks = [t for t, _ in spans]
    for i in range(len(toks) - n + 1):
        if tuple(toks[i:i + n]) in bad:
            return spans[i][1]
    return -1


def overlaps(text, reference, n=8, allow=''):
    """True when text shares a run of n tokens with the reference that is not already in `allow`."""
    return leak_at(text, reference, allow, n) >= 0


def safe_prefix(text, at):
    """The part of a reply before a leak at char `at`: cut before the code block or line it starts in."""
    head = text[:at]
    if head.count('```') % 2:  # inside a fenced block: drop the whole block
        head = head[:head.rfind('```')]
    else:
        head = head[:head.rfind('\n') + 1]
    return head.rstrip()


def _diverges(user_ns, ref_ns, schema, inp, valid):
    """None when the input is fine for both; else a dict describing the failure."""
    try:
        if not valid(inp):
            return None
    except Exception:
        return None
    kind, expected = _outcome(ref_ns, schema, inp)
    if kind == 'error':
        return None  # not a legal input for this problem
    kind, got = _outcome(user_ns, schema, inp)
    if kind == 'error':
        return {'input': inp, 'expected': expected, 'error': got}
    if not same(schema, got, expected, inp):
        return {'input': inp, 'expected': expected, 'got': got}
    return None


def hunt(user_code, ref_code, schema, gen_code, budget=1000, seed=0, want=4):
    """Bandit fuzzing: generator arms are tried with UCB1 and rewarded for divergences.
    Input size grows with the round. Returns the smallest failing input found (or None) plus stats."""
    try:
        user_ns = load(user_code)
    except Exception as exc:  # code that does not load has nothing to hunt; the tests already report the error
        return {'failure': None, 'tries': 0, 'arms': {}, 'error': _error_text(exc)}
    ref_ns = load(ref_code)
    arms, valid = load_generators(gen_code)
    rng = random.Random(seed)
    names = sorted(arms)
    tries = {n: 0 for n in names}
    hits = {n: 0 for n in names}
    found = []
    for t in range(1, budget + 1):
        if t <= len(names):
            arm = names[t - 1]
        else:
            arm = max(names, key=lambda n: hits[n] / tries[n] + math.sqrt(2 * math.log(t) / tries[n]))
        size = 1 + min(40, t // 25)  # start tiny, grow slowly
        tries[arm] += 1
        try:
            inp = arms[arm](rng, size)
        except Exception:
            continue
        bad = _diverges(user_ns, ref_ns, schema, inp, valid)
        if bad:
            hits[arm] += 1
            found.append(dict(bad, arm=arm, tries=t))
            if len(found) >= want:
                break
    best = min(found, key=lambda f: size_of(f['input'])) if found else None
    return {'failure': best, 'tries': sum(tries.values()), 'arms': {n: [tries[n], hits[n]] for n in names}}


# ---------------------------------------------------------------- shrinking (ddmin)
def _ddmin(seq, fails):
    """Zeller's delta debugging over a list: the smallest sublist (by removal) that still fails."""
    n = 2
    while len(seq) >= 2:
        chunk = max(1, len(seq) // n)
        subsets = [seq[i:i + chunk] for i in range(0, len(seq), chunk)]
        reduced = False
        for i in range(len(subsets)):
            complement = [x for j, s in enumerate(subsets) if j != i for x in s]
            if fails(complement):
                seq, n, reduced = complement, max(n - 1, 2), True
                break
        if not reduced:
            if n >= len(seq):
                break
            n = min(len(seq), n * 2)
    if len(seq) == 1 and fails([]):
        return []
    return seq


def _simpler_values(v):
    if isinstance(v, bool) or v is None:
        return []
    if isinstance(v, int):
        cands = [0, 1, -1, v // 2, v - 1 if v > 0 else v + 1]
        return [c for c in dict.fromkeys(cands) if abs(c) < abs(v) or (abs(c) == abs(v) and c > v)]
    if isinstance(v, str) and len(v) == 1:
        return [c for c in 'abc' if c < v]
    return []


def _relabels(value):
    """Smaller-symbol renamings to try: by first appearance ('cacb' -> 'abac') and order-preserving
    ([-75, 0, -75] -> [0, 1, 0]). The shrinker keeps one only if the input still fails."""
    def first_seen(symbols):
        order = list(dict.fromkeys(symbols))
        return order
    out = []
    if isinstance(value, str) or (isinstance(value, list) and value and all(isinstance(x, str) for x in value)):
        flat = value if isinstance(value, str) else ''.join(value)
        for order in (first_seen(flat), sorted(set(flat))):
            if len(order) > 26:
                continue
            table = {c: chr(ord('a') + i) for i, c in enumerate(order)}
            out.append(''.join(table[c] for c in value) if isinstance(value, str)
                       else [''.join(table[c] for c in w) for w in value])
    elif isinstance(value, list) and value and all(isinstance(x, int) and not isinstance(x, bool) for x in value):
        for order in (sorted(set(value)), first_seen(value)):
            table = {v: i for i, v in enumerate(order)}
            out.append([table[v] for v in value])
    return [v for v in out if v != value]


def shrink(user_code, ref_code, schema, gen_code, failing, max_checks=3000):
    """Make a failing input as small as possible while it stays valid and still fails."""
    user_ns, ref_ns = load(user_code), load(ref_code)
    _, valid = load_generators(gen_code)
    checks = [0]

    def still_fails(inp):
        if checks[0] >= max_checks:
            return None
        checks[0] += 1
        return _diverges(user_ns, ref_ns, schema, inp, valid)

    current = copy.deepcopy(failing['input'])
    result = _diverges(user_ns, ref_ns, schema, current, valid) or failing
    changed = True
    while changed and checks[0] < max_checks:
        changed = False
        for key in list(current):
            value = current[key]
            if isinstance(value, (list, str)) and len(value) > 0:
                as_list = list(value)
                rebuild = (lambda xs: ''.join(xs)) if isinstance(value, str) else (lambda xs: xs)

                def fails(xs, key=key, rebuild=rebuild):
                    return still_fails({**current, key: rebuild(xs)}) is not None

                smaller = _ddmin(as_list, fails)
                if len(smaller) < len(as_list):
                    current = {**current, key: rebuild(smaller)}
                    changed = True
                for renamed in _relabels(current[key]):
                    if still_fails({**current, key: renamed}):
                        current, changed = {**current, key: renamed}, True
                        break
                # simplify elements one by one (ints toward 0, letters toward 'a')
                items = list(current[key])
                for i, item in enumerate(items):
                    for cand in _simpler_values(item):
                        trial = items[:i] + [cand] + items[i + 1:]
                        if still_fails({**current, key: rebuild(trial)}):
                            items, changed = trial, True
                            current = {**current, key: rebuild(items)}
                            break
            elif isinstance(value, int) and not isinstance(value, bool):
                for cand in _simpler_values(value):
                    if still_fails({**current, key: cand}):
                        current, changed = {**current, key: cand}, True
                        break
    final = _diverges(user_ns, ref_ns, schema, current, valid)
    return dict(final or result, checks=checks[0])


# ---------------------------------------------------------------- tracing
class _TraceFull(Exception):
    pass


def _snap(v, depth=0):
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return str(v)  # JSON (and Postgres JSONB) has no inf/nan
    if v is None or isinstance(v, (bool, int, float)):
        return v
    if isinstance(v, str):
        return v if len(v) <= 60 else v[:57] + '...'
    if depth >= 2:
        return f'<{type(v).__name__}>'
    if isinstance(v, ListNode):
        try:
            return {'ListNode': from_linked(v, limit=20)}
        except ValueError:
            return '<ListNode cycle>'
    if isinstance(v, TreeNode):
        return {'TreeNode': v.val}
    if isinstance(v, (list, tuple)):
        out = [_snap(x, depth + 1) for x in v[:20]]
        return out + ['...'] if len(v) > 20 else out
    if isinstance(v, (set, frozenset)):
        return {'set': [_snap(x, depth + 1) for x in sorted(v, key=repr)[:20]]}
    if isinstance(v, dict):
        return {str(k): _snap(x, depth + 1) for k, x in list(v.items())[:20]}
    if isinstance(v, collections.deque):
        return {'deque': [_snap(x, depth + 1) for x in list(v)[:20]]}
    return repr(v)[:60]


def trace(code, schema, inp, max_steps=400):
    """Step-by-step run on one (small) input: the line about to run and the locals at that moment."""
    ns = load(code)
    steps = []

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != SOLUTION_FILE:
            return None
        if event in ('line', 'return'):
            if len(steps) >= max_steps:
                raise _TraceFull()
            local = {k: _snap(v) for k, v in frame.f_locals.items() if k != 'self' and not k.startswith('__')}
            step = {'line': frame.f_lineno, 'fn': frame.f_code.co_name, 'event': event, 'locals': local}
            if event == 'return':
                step['value'] = _snap(arg)
            steps.append(step)
        return tracer

    out = {'input': inp, 'steps': steps, 'truncated': False}
    sys.settrace(tracer)
    try:
        out['result'] = invoke(ns, schema, inp)
    except _TraceFull:
        out['truncated'] = True
    except Exception as exc:
        out['error'] = _error_text(exc)
    finally:
        sys.settrace(None)
    return out


# ---------------------------------------------------------------- visualizer (Python Tutor style)
_MISSING = object()


def visualize(code, schema, inp, max_steps=600, max_objs=60):
    """Step-by-step run on one input for the visualizer. Each step: the event and line, the call stack (outermost
    first) with every frame's variables, the objects those variables reach keyed by identity (so a list shared by
    two names, or node.next, is one object with two arrows), and how much was printed so far.
    Values: {'t': type, 'p': plain value} for numbers, strings, bools and None; {'r': id} for everything else."""
    import io
    import types
    from contextlib import redirect_stdout
    ns = load(code)
    steps, printed = [], io.StringIO()

    def snapshot(frames, extra=_MISSING):
        """(stack, heap, encoded extra): the frames' variables and every object they reach, plus one more value
        (a return value) encoded against the same heap."""
        heap = {}

        def enc(v):
            if v is None:
                return {'t': 'None', 'p': None}
            if isinstance(v, bool):
                return {'t': 'bool', 'p': v}
            if isinstance(v, int):
                return {'t': 'int', 'p': v if abs(v) < 2 ** 53 else str(v)}
            if isinstance(v, float):
                return {'t': 'float', 'p': v if math.isfinite(v) else str(v)}
            if isinstance(v, str):
                return {'t': 'str', 'p': v if len(v) <= 80 else v[:77] + '...'}
            oid = f'o{id(v)}'  # not a bare number: JavaScript sorts number-like keys
            if oid not in heap:
                if len(heap) >= max_objs:
                    return {'t': 'more', 'p': type(v).__name__}
                heap[oid] = None  # claimed before describing, so cycles end here
                heap[oid] = describe(v)
            return {'r': oid}

        def describe(v):
            name = type(v).__name__
            if isinstance(v, (list, tuple, collections.deque)):
                items = list(v)
                kind = 'tuple' if isinstance(v, tuple) else 'deque' if isinstance(v, collections.deque) else 'list'
                return {'k': kind, 'cls': name, 'items': [enc(x) for x in items[:40]], 'more': max(0, len(items) - 40)}
            if isinstance(v, (set, frozenset)):
                items = sorted(v, key=repr)
                return {'k': 'set', 'cls': name, 'items': [enc(x) for x in items[:40]], 'more': max(0, len(items) - 40)}
            if isinstance(v, dict):
                items = list(v.items())
                return {'k': 'dict', 'cls': name, 'entries': [[enc(k), enc(x)] for k, x in items[:40]], 'more': max(0, len(items) - 40)}
            if isinstance(v, (types.FunctionType, types.MethodType, types.BuiltinFunctionType)):
                return {'k': 'fn', 'cls': getattr(v, '__qualname__', getattr(v, '__name__', 'function'))}
            if isinstance(v, type):
                return {'k': 'fn', 'cls': f'class {v.__name__}'}
            d = getattr(v, '__dict__', None)
            if isinstance(d, dict):
                fields = [(k, x) for k, x in d.items() if not k.startswith('__')]
                return {'k': 'obj', 'cls': name, 'fields': [[k, enc(x)] for k, x in fields[:12]]}
            return {'k': 'other', 'cls': name, 'repr': repr(v)[:80]}

        stack = []
        for f in frames:
            names = []
            for k, v in f.f_locals.items():
                if k.startswith('__') or isinstance(v, types.ModuleType):
                    continue
                if k == 'self' and type(v).__name__ == 'Solution' and not getattr(v, '__dict__', None):
                    continue  # the empty Solution() wrapper says nothing
                names.append([k, enc(v)])
            stack.append({'fn': f.f_code.co_name, 'line': f.f_lineno, 'vars': names})
        return stack, heap, (None if extra is _MISSING else enc(extra))

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != SOLUTION_FILE:
            return None
        if event not in ('call', 'line', 'return', 'exception'):
            return tracer
        if len(steps) >= max_steps:
            raise _TraceFull()
        frames, f = [], frame
        while f is not None and f.f_code.co_filename == SOLUTION_FILE:
            frames.append(f)
            f = f.f_back
        frames.reverse()
        stack, heap, ret = snapshot(frames, arg if event == 'return' else _MISSING)
        step = {'event': event, 'line': frame.f_lineno, 'fn': frame.f_code.co_name, 'stack': stack, 'heap': heap,
                'out': len(printed.getvalue())}
        if event == 'return':
            step['ret'] = ret
        elif event == 'exception':
            step['exc'] = f'{arg[0].__name__}: {arg[1]}'[:200]
        steps.append(step)
        return tracer

    out = {'input': inp, 'steps': steps, 'truncated': False}
    sys.settrace(tracer)
    try:
        with redirect_stdout(printed):
            out['result'] = invoke(ns, schema, inp)
    except _TraceFull:
        out['truncated'] = True
    except Exception as exc:
        out['error'] = _error_text(exc)
    finally:
        sys.settrace(None)
    out['stdout'] = printed.getvalue()[:20000]
    return out


# ---------------------------------------------------------------- invariant validation
def load_predicates(pred_code):
    """Predicates are plain functions `name(steps, inp, result) -> bool`; their docstring says the rule in words."""
    ns = load(pred_code, '<invariants>')
    return {k: v for k, v in ns.items() if callable(v) and not k.startswith('_') and getattr(v, '__module__', None) == 'solution'
            and k not in _prelude()}


def validate(code, schema, pred_code, passing, ce_input, names=None, proposed=None):
    """v2's rule: a proposed invariant is valid when it HOLDS on every input the user's code passes
    and FAILS on the counterexample. Executed results decide; nothing here trusts model text.
    The model's rule (`proposed`) loads apart from the curated ones, so a rule that does not even load (a syntax error,
    an undefined name at module level) is rejected with its error and the curated rules are still checked."""
    preds, broken = {}, {}
    for src, label in ((pred_code, 'invariants'), (proposed, 'proposed')):
        if src:
            try:
                preds.update(load_predicates(src))
            except Exception as exc:
                broken[label] = f'{type(exc).__name__}: {exc}'
    if names:
        preds = {k: v for k, v in preds.items() if k in names}
    runs = [trace(code, schema, inp) for inp in passing[:5]]
    ce_run = trace(code, schema, ce_input)
    out = {}
    for name, fn in preds.items():
        res = {'doc': (fn.__doc__ or '').strip(), 'holds_on_passes': True, 'fails_on_ce': False, 'error': None}
        try:
            for run in runs:
                if not fn(run['steps'], run['input'], run.get('result')):
                    res['holds_on_passes'] = False
                    break
            res['fails_on_ce'] = not fn(ce_run['steps'], ce_run['input'], ce_run.get('result'))
        except Exception as exc:
            res['error'] = f'{type(exc).__name__}: {exc}'
            res['holds_on_passes'] = res['fails_on_ce'] = False
        res['valid'] = res['holds_on_passes'] and res['fails_on_ce']
        out[name] = res
    for label, err in broken.items():
        out[label] = {'doc': '', 'holds_on_passes': False, 'fails_on_ce': False, 'error': err, 'valid': False}
    return {'results': out, 'ce_trace': ce_run}


# ---------------------------------------------------------------- browser entry point
def run_json(request_json):
    """Single entry point for the Pyodide worker: JSON in, JSON out."""
    req = json.loads(request_json)
    kind = req['kind']
    if kind == 'tests':
        res = run_tests(req['code'], req['schema'], req['tests'])
    elif kind == 'judge':
        # tests, then the adversary, in one trip (the web app splits it in two so each part keeps its own time limit)
        res = run_tests(req['code'], req['schema'], req['tests'])
        if res['verdict'] != 'time_limit' and req.get('hunt'):
            res['hunt'] = json.loads(run_json(json.dumps({'kind': 'hunt', **req['hunt']})))
    elif kind == 'hunt':
        res = hunt(req['code'], req['reference'], req['schema'], req['generators'],
                   budget=req.get('budget', 1000), seed=req.get('seed', 0))
        if res['failure']:
            res['failure'] = shrink(req['code'], req['reference'], req['schema'], req['generators'], res['failure'])
            if req.get('trace'):  # one browser round trip instead of two
                res['trace'] = trace(req['code'], req['schema'], res['failure']['input'])
    elif kind == 'shrink':
        res = shrink(req['code'], req['reference'], req['schema'], req['generators'], req['failing'])
        if req.get('trace'):
            res = {**res, 'trace': trace(req['code'], req['schema'], res['input'])}
    elif kind == 'trace':
        res = trace(req['code'], req['schema'], req['input'])
    elif kind == 'visualize':
        res = visualize(req['code'], req['schema'], req['input'])
    elif kind == 'validate':
        res = validate(req['code'], req['schema'], req['predicates'], req['passing'], req['ce_input'], req.get('names'),
                       req.get('proposed'))
        if req.get('probes'):  # fingerprint outputs ride along, in case no invariant holds
            res['outcomes'] = probe(req['code'], req['schema'], req['probes'])
    elif kind == 'probe':
        res = {'outcomes': probe(req['code'], req['schema'], req['inputs'])}
    elif kind == 'run_code':
        # "proposes, sandbox decides": run the user's code on one probe input the agent asked about
        kind_, value = _outcome(load(req['code']), req['schema'], req['input'])
        res = {'ok': kind_ == 'ok', 'result' if kind_ == 'ok' else 'error': value}
    else:
        raise ValueError(f'unknown request kind {kind!r}')
    return json.dumps(_finite(res), default=str)


def _finite(x):
    """inf/nan become strings: the browser's JSON and Postgres JSONB both reject them."""
    if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
        return str(x)
    if isinstance(x, dict):
        return {k: _finite(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_finite(v) for v in x]
    return x
