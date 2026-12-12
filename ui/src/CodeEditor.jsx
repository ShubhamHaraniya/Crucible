import { useEffect, useRef } from 'react'
import { EditorState, Compartment, Prec, RangeSet, StateEffect, StateField, EditorSelection } from '@codemirror/state'
import {
  EditorView, Decoration, GutterMarker, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
  drawSelection, dropCursor, highlightSpecialChars, rectangularSelection, crosshairCursor, gutterLineClass,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, toggleComment } from '@codemirror/commands'
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { python, pythonLanguage } from '@codemirror/lang-python'
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, snippetCompletion } from '@codemirror/autocomplete'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { indentationMarkers } from '@replit/codemirror-indentation-markers'
import { tags as t } from '@lezer/highlight'

/* ================================================================
   The solution editor (CodeMirror 6): Python highlighting, indent guides, Tab-to-accept completion,
   auto-closing brackets, bracket matching, folding, search, and a red mark on the line a trace blames.
   Ctrl/Cmd+Enter is left to the workspace (Run); Shift adds Submit.
   ================================================================ */

/* ---------- completions beyond CodeMirror's own (locals, builtins, keywords) ---------- */
const MODULES = {
  heapq: ['heappush', 'heappop', 'heapify', 'heappushpop', 'heapreplace', 'nlargest', 'nsmallest'],
  collections: ['Counter', 'defaultdict', 'deque', 'OrderedDict', 'namedtuple'],
  math: ['inf', 'sqrt', 'gcd', 'lcm', 'ceil', 'floor', 'log2', 'comb', 'perm', 'isqrt', 'pi'],
  bisect: ['bisect_left', 'bisect_right', 'insort', 'insort_left'],
  itertools: ['accumulate', 'combinations', 'permutations', 'product', 'chain', 'groupby', 'zip_longest', 'pairwise'],
  functools: ['lru_cache', 'cache', 'reduce', 'cmp_to_key'],
  string: ['ascii_lowercase', 'ascii_uppercase', 'digits'],
}
const METHODS = [
  ['append', 'list'], ['extend', 'list'], ['pop', 'list · dict · set'], ['insert', 'list'], ['remove', 'list · set'],
  ['index', 'list · str'], ['count', 'list · str'], ['sort', 'list'], ['reverse', 'list'], ['copy', 'list · dict · set'], ['clear', 'list · dict · set'],
  ['get', 'dict'], ['items', 'dict'], ['keys', 'dict'], ['values', 'dict'], ['setdefault', 'dict'], ['update', 'dict · set'],
  ['add', 'set'], ['discard', 'set'], ['union', 'set'], ['intersection', 'set'], ['difference', 'set'], ['issubset', 'set'],
  ['appendleft', 'deque'], ['popleft', 'deque'], ['extendleft', 'deque'], ['rotate', 'deque'], ['most_common', 'Counter'],
  ['split', 'str'], ['join', 'str'], ['strip', 'str'], ['lower', 'str'], ['upper', 'str'], ['isalnum', 'str'], ['isalpha', 'str'],
  ['isdigit', 'str'], ['isspace', 'str'], ['startswith', 'str'], ['endswith', 'str'], ['replace', 'str'], ['find', 'str'], ['ljust', 'str'], ['zfill', 'str'],
  ['val', 'node'], ['next', 'ListNode'], ['left', 'TreeNode'], ['right', 'TreeNode'], ['neighbors', 'Node'],
]
const NAMES = [
  ...Object.keys(MODULES).map((m) => ({ label: m, type: 'namespace', detail: 'module' })),
  ...['Counter', 'defaultdict', 'deque', 'List', 'Optional', 'Dict', 'Set', 'Tuple', 'ListNode', 'TreeNode'].map((l) => ({ label: l, type: 'class', boost: -1 })),
  ...['float("inf")', 'float("-inf")'].map((l) => ({ label: l, type: 'constant', detail: 'infinity' })),
]
const SNIPPETS = [
  snippetCompletion('for i in range(len(${nums})):\n\t${}', { label: 'for i in range(len(…))', detail: 'loop over indexes', type: 'keyword' }),
  snippetCompletion('for i, ${x} in enumerate(${nums}):\n\t${}', { label: 'for i, x in enumerate(…)', detail: 'index and value', type: 'keyword' }),
  snippetCompletion('while ${l} < ${r}:\n\t${}', { label: 'while l < r', detail: 'two pointers', type: 'keyword' }),
  snippetCompletion('l, r = 0, len(${nums}) - 1', { label: 'l, r = 0, len(…) - 1', detail: 'two pointers', type: 'variable' }),
  snippetCompletion('mid = (${l} + ${r}) // 2', { label: 'mid = (l + r) // 2', detail: 'binary search', type: 'variable' }),
  snippetCompletion('seen = {}', { label: 'seen = {}', detail: 'hash map', type: 'variable' }),
  snippetCompletion('def dfs(${node}):\n\tif not ${node}:\n\t\treturn ${}\n\t', { label: 'def dfs(node)', detail: 'recursive DFS', type: 'function' }),
  snippetCompletion('q = deque([${start}])\nwhile q:\n\t${node} = q.popleft()\n\t${}', { label: 'BFS with deque', detail: 'queue loop', type: 'function' }),
  snippetCompletion('@cache\ndef dp(${i}):\n\t${}', { label: '@cache def dp(i)', detail: 'memoised recursion', type: 'function' }),
]
function extraCompletions(ctx) {
  const dot = ctx.matchBefore(/([A-Za-z_][\w]*)\.(\w*)$/)
  if (dot) {
    const [, owner] = dot.text.match(/([A-Za-z_][\w]*)\./)
    const from = dot.from + owner.length + 1
    if (MODULES[owner]) return { from, options: MODULES[owner].map((m) => ({ label: m, type: 'function', detail: owner })), validFor: /^\w*$/ }
    return { from, options: METHODS.map(([m, d]) => ({ label: m, type: 'method', detail: d })), validFor: /^\w*$/ }
  }
  const word = ctx.matchBefore(/[A-Za-z_]\w*$/)
  if (!word || (word.from === word.to && !ctx.explicit)) return null
  // a name already in the code is suggested by the editor itself: skip ours so it is not listed twice
  const text = ctx.state.doc.toString()
  const names = NAMES.filter((n) => !new RegExp(`\\b${n.label.replace(/[^\w]/g, '\\$&')}\\b`).test(text.slice(0, word.from) + text.slice(word.to)))
  return { from: word.from, options: [...names, ...SNIPPETS], validFor: /^\w*$/ }
}

/* ---------- the line a trace blames: red background + a dot in the gutter ---------- */
const setBug = StateEffect.define()
const bugLineDeco = Decoration.line({ class: 'cm-bugline' })
const bugField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (!e.is(setBug)) continue
      const n = e.value
      deco = n == null || n < 0 || n >= tr.state.doc.lines ? Decoration.none : Decoration.set([bugLineDeco.range(tr.state.doc.line(n + 1).from)])
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})
class BugMarker extends GutterMarker { elementClass = 'cm-bug-gutter' }
const bugMarker = new BugMarker()
const bugGutterClass = gutterLineClass.compute([bugField], (state) => {
  const ranges = []
  state.field(bugField).between(0, state.doc.length, (from) => { ranges.push(bugMarker.range(from)) })
  return RangeSet.of(ranges)
})

/* The visualizer's position: the line that runs next (arrow in the gutter) and the one that just ran. */
const setExec = StateEffect.define()
const nextDeco = Decoration.line({ class: 'cm-exec-next' })
const prevDeco = Decoration.line({ class: 'cm-exec-prev' })
const execField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (!e.is(setExec)) continue
      const { next, prev } = e.value || {}
      const ok = (n) => n != null && n >= 1 && n <= tr.state.doc.lines
      const r = []
      if (ok(prev) && prev !== next) r.push({ at: tr.state.doc.line(prev).from, d: prevDeco })
      if (ok(next)) r.push({ at: tr.state.doc.line(next).from, d: nextDeco })
      r.sort((x, y) => x.at - y.at)
      deco = Decoration.set(r.map((x) => x.d.range(x.at)))
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})
class ExecMarker extends GutterMarker { constructor(cls) { super(); this.elementClass = cls } }
const nextMark = new ExecMarker('cm-exec-gutter-next')
const prevMark = new ExecMarker('cm-exec-gutter-prev')
const execGutterClass = gutterLineClass.compute([execField], (state) => {
  const ranges = []
  state.field(execField).between(0, state.doc.length, (from, _to, d) => { ranges.push((d.spec.class === 'cm-exec-next' ? nextMark : prevMark).range(from)) })
  return RangeSet.of(ranges)
})

/* Tab: take the open suggestion; else indent the selection, or insert spaces at the cursor. */
const tabKey = (view) => {
  if (acceptCompletion(view)) return true
  if (!view.state.selection.ranges.every((r) => r.empty)) return indentMore(view)
  const unit = view.state.facet(indentUnit)
  view.dispatch(view.state.changeByRange((r) => ({ changes: { from: r.from, insert: unit }, range: EditorSelection.cursor(r.from + unit.length) })), { scrollIntoView: true, userEvent: 'input' })
  return true
}

const ink = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], color: 'var(--syn-kw)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--syn-fn)' },
  { tag: t.definition(t.function(t.variableName)), color: 'var(--syn-fn)', fontWeight: '600' },
  { tag: [t.className, t.definition(t.className), t.typeName], color: 'var(--syn-cls)' },
  { tag: [t.standard(t.variableName), t.special(t.variableName)], color: 'var(--syn-bi)' },
  { tag: t.self, color: 'var(--syn-kw)', fontStyle: 'italic' },
  { tag: [t.string, t.special(t.string)], color: 'var(--syn-str)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--syn-num)' },
  { tag: t.comment, color: 'var(--syn-com)', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: 'var(--syn-op)' },
  { tag: t.propertyName, color: 'var(--ink)' },
])

// Every colour comes from the app's theme tokens, so the editor follows light and dark mode.
const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--ed-size, 14px)', backgroundColor: 'var(--navy)', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: "'Geist Mono', ui-monospace, Menlo, monospace", lineHeight: '1.7' },
  '.cm-content': { padding: '12px 0 40vh', caretColor: 'var(--blue)' },
  '.cm-line': { padding: '0 18px 0 6px' },
  '.cm-gutters': { backgroundColor: 'var(--navy)', color: 'var(--dim)', border: 'none', paddingLeft: '8px' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '32px', padding: '0 10px 0 6px' },
  '.cm-activeLine': { backgroundColor: 'var(--card-2)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--navy)', color: 'var(--ink)', fontWeight: '600' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--blue)', marginLeft: '-1px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--blue-2) 24%, transparent) !important' },
  '.cm-selectionMatch': { backgroundColor: 'var(--marker-soft)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--blue-soft)', outline: '1px solid var(--blue-line)' },
  '.cm-nonmatchingBracket': { backgroundColor: 'var(--red-soft)' },
  '.cm-foldGutter .cm-gutterElement': { color: 'var(--dim)', padding: '0 4px', cursor: 'pointer' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--paper-2)', border: 'none', color: 'var(--muted)', padding: '0 6px', borderRadius: '6px' },
  '.cm-bugline': { backgroundColor: 'var(--red-soft)', textDecoration: 'underline wavy var(--red)', textDecorationThickness: '1.3px', textUnderlineOffset: '5px' },
  '.cm-bug-gutter': { color: 'var(--red) !important', fontWeight: '700' },
  '.cm-exec-next': { backgroundColor: 'var(--blue-soft)', boxShadow: 'inset 3px 0 0 var(--blue)' },
  '.cm-exec-prev': { backgroundColor: 'var(--green-soft)' },
  '.cm-exec-gutter-next': { color: 'var(--blue) !important', fontWeight: '700', position: 'relative' },
  '.cm-exec-gutter-next::before': { content: '"➜"', position: 'absolute', left: '-4px', color: 'var(--blue)' },
  '.cm-exec-gutter-prev': { color: 'var(--green) !important', position: 'relative' },
  '.cm-exec-gutter-prev::before': { content: '"➜"', position: 'absolute', left: '-4px', color: 'var(--green-line)' },
  '.cm-tooltip': { border: '1px solid var(--rule-2)', borderRadius: '14px', backgroundColor: 'var(--card)', color: 'var(--ink)', boxShadow: 'var(--shadow-md)', overflow: 'hidden' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: "'Geist Mono', monospace", fontSize: '13px', maxHeight: '260px', padding: '4px' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '4px 10px !important', borderRadius: '8px', lineHeight: '1.6' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--blue-soft)', color: 'var(--ink)' },
  '.cm-completionDetail': { fontFamily: 'var(--font)', fontStyle: 'normal', color: 'var(--muted)', marginLeft: '12px', fontSize: '12px' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700', color: 'var(--blue)' },
  '.cm-completionIcon': { opacity: 0.7, width: '1.2em' },
  '.cm-panels': { backgroundColor: 'var(--paper-2)', color: 'var(--ink)', borderColor: 'var(--rule-2)' },
  '.cm-panel.cm-search': { fontFamily: 'var(--font)', padding: '8px 10px' },
  '.cm-panel.cm-search input, .cm-panel.cm-search button': { borderRadius: '8px' },
  '.cm-textfield': { backgroundColor: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--rule-2)' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--rule-2)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--amber-2) 30%, transparent)' },
  '.cm-snippetField': { backgroundColor: 'var(--blue-soft)' },
  '.cm-indentation-marker': {},
})

const markerTheme = indentationMarkers({
  highlightActiveBlock: true, hideFirstIndent: false, markerType: 'fullScope', thickness: 1,
  colors: { light: 'var(--rule-2)', activeLight: 'var(--dim)', dark: 'var(--rule-2)', activeDark: 'var(--dim)' },
})

export default function CodeEditor({ value, onChange, bugLine = null, exec = null, tab = 4, label = 'Code editor' }) {
  const host = useRef(null)
  const view = useRef(null)
  const tabConf = useRef(new Compartment())
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(), foldGutter({ openText: '▾', closedText: '▸' }), highlightActiveLineGutter(), highlightSpecialChars(), history(),
          drawSelection(), dropCursor(), EditorState.allowMultipleSelections.of(true), indentOnInput(),
          bracketMatching(), closeBrackets(), rectangularSelection(), crosshairCursor(), highlightActiveLine(), highlightSelectionMatches(),
          python(), pythonLanguage.data.of({ autocomplete: extraCompletions }),
          autocompletion({ activateOnTyping: true, icons: true, maxRenderedOptions: 40 }),
          syntaxHighlighting(ink), markerTheme, theme, bugField, bugGutterClass, execField, execGutterClass,
          tabConf.current.of([indentUnit.of(' '.repeat(tab)), EditorState.tabSize.of(tab)]),
          Prec.highest(keymap.of([{ key: 'Tab', run: tabKey, shift: indentLess }, { key: 'Mod-/', run: toggleComment }])),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap.filter((k) => k.key !== 'Mod-Enter' && k.key !== 'Shift-Mod-Enter'),
            ...historyKeymap, ...searchKeymap, ...foldKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current?.(u.state.doc.toString(), u.state.selection.main.head)
          }),
        ],
      }),
    })
    view.current = v
    requestAnimationFrame(() => v.contentDOM.focus({ preventScroll: true }))
    return () => v.destroy()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // outside changes (reset, a loaded submission) replace the document
  useEffect(() => {
    const v = view.current
    if (!v || v.state.doc.toString() === value) return
    const head = Math.min(v.state.selection.main.head, value.length)
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value }, selection: { anchor: head } })
  }, [value])

  useEffect(() => { view.current?.dispatch({ effects: setBug.of(bugLine) }) }, [bugLine])

  useEffect(() => {
    const v = view.current
    if (!v) return
    v.dispatch({ effects: setExec.of(exec) })
    if (exec?.next && exec.next <= v.state.doc.lines) {
      v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(exec.next).from, { y: 'nearest' }) })
    }
  }, [exec?.next, exec?.prev])

  useEffect(() => {
    view.current?.dispatch({ effects: tabConf.current.reconfigure([indentUnit.of(' '.repeat(tab)), EditorState.tabSize.of(tab)]) })
  }, [tab])

  return <div className="cm-host" ref={host} />
}
