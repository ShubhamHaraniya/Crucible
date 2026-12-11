/* ================================================================
   Mock data. Every export here is what the FastAPI backend will
   serve later — keep the shapes, swap the source.
   ================================================================ */

export const slugify = (t) => t.toLowerCase().replace(/[()]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

/* NeetCode 150, grouped by pattern (titles + difficulty only; statements
   are linked out, never copied). */
const RAW = {
  'Arrays & Hashing': [['Contains Duplicate', 'E'], ['Valid Anagram', 'E'], ['Two Sum', 'E'], ['Group Anagrams', 'M'], ['Top K Frequent Elements', 'M'], ['Encode and Decode Strings', 'M'], ['Product of Array Except Self', 'M'], ['Valid Sudoku', 'M'], ['Longest Consecutive Sequence', 'M']],
  'Two Pointers': [['Valid Palindrome', 'E'], ['Two Sum II - Input Array Is Sorted', 'M'], ['3Sum', 'M'], ['Container With Most Water', 'M'], ['Trapping Rain Water', 'H']],
  'Sliding Window': [['Best Time to Buy and Sell Stock', 'E'], ['Longest Substring Without Repeating Characters', 'M'], ['Longest Repeating Character Replacement', 'M'], ['Permutation in String', 'M'], ['Minimum Window Substring', 'H'], ['Sliding Window Maximum', 'H']],
  Stack: [['Valid Parentheses', 'E'], ['Min Stack', 'M'], ['Evaluate Reverse Polish Notation', 'M'], ['Generate Parentheses', 'M'], ['Daily Temperatures', 'M'], ['Car Fleet', 'M'], ['Largest Rectangle in Histogram', 'H']],
  'Binary Search': [['Binary Search', 'E'], ['Search a 2D Matrix', 'M'], ['Koko Eating Bananas', 'M'], ['Find Minimum in Rotated Sorted Array', 'M'], ['Search in Rotated Sorted Array', 'M'], ['Time Based Key-Value Store', 'M'], ['Median of Two Sorted Arrays', 'H']],
  'Linked List': [['Reverse Linked List', 'E'], ['Merge Two Sorted Lists', 'E'], ['Linked List Cycle', 'E'], ['Reorder List', 'M'], ['Remove Nth Node From End of List', 'M'], ['Copy List with Random Pointer', 'M'], ['Add Two Numbers', 'M'], ['Find the Duplicate Number', 'M'], ['LRU Cache', 'M'], ['Merge k Sorted Lists', 'H'], ['Reverse Nodes in k-Group', 'H']],
  Trees: [['Invert Binary Tree', 'E'], ['Maximum Depth of Binary Tree', 'E'], ['Diameter of Binary Tree', 'E'], ['Balanced Binary Tree', 'E'], ['Same Tree', 'E'], ['Subtree of Another Tree', 'E'], ['Lowest Common Ancestor of a Binary Search Tree', 'M'], ['Binary Tree Level Order Traversal', 'M'], ['Binary Tree Right Side View', 'M'], ['Count Good Nodes in Binary Tree', 'M'], ['Validate Binary Search Tree', 'M'], ['Kth Smallest Element in a BST', 'M'], ['Construct Binary Tree from Preorder and Inorder Traversal', 'M'], ['Binary Tree Maximum Path Sum', 'H'], ['Serialize and Deserialize Binary Tree', 'H']],
  Tries: [['Implement Trie (Prefix Tree)', 'M'], ['Design Add and Search Words Data Structure', 'M'], ['Word Search II', 'H']],
  'Heap / Priority Queue': [['Kth Largest Element in a Stream', 'E'], ['Last Stone Weight', 'E'], ['K Closest Points to Origin', 'M'], ['Kth Largest Element in an Array', 'M'], ['Task Scheduler', 'M'], ['Design Twitter', 'M'], ['Find Median from Data Stream', 'H']],
  Backtracking: [['Subsets', 'M'], ['Combination Sum', 'M'], ['Combination Sum II', 'M'], ['Permutations', 'M'], ['Subsets II', 'M'], ['Word Search', 'M'], ['Palindrome Partitioning', 'M'], ['Letter Combinations of a Phone Number', 'M'], ['N-Queens', 'H']],
  Graphs: [['Number of Islands', 'M'], ['Max Area of Island', 'M'], ['Clone Graph', 'M'], ['Walls and Gates', 'M'], ['Rotting Oranges', 'M'], ['Pacific Atlantic Water Flow', 'M'], ['Surrounded Regions', 'M'], ['Course Schedule', 'M'], ['Course Schedule II', 'M'], ['Graph Valid Tree', 'M'], ['Number of Connected Components in an Undirected Graph', 'M'], ['Redundant Connection', 'M'], ['Word Ladder', 'H']],
  'Advanced Graphs': [['Network Delay Time', 'M'], ['Reconstruct Itinerary', 'H'], ['Min Cost to Connect All Points', 'M'], ['Swim in Rising Water', 'H'], ['Alien Dictionary', 'H'], ['Cheapest Flights Within K Stops', 'M']],
  '1-D DP': [['Climbing Stairs', 'E'], ['Min Cost Climbing Stairs', 'E'], ['House Robber', 'M'], ['House Robber II', 'M'], ['Longest Palindromic Substring', 'M'], ['Palindromic Substrings', 'M'], ['Decode Ways', 'M'], ['Coin Change', 'M'], ['Maximum Product Subarray', 'M'], ['Word Break', 'M'], ['Longest Increasing Subsequence', 'M'], ['Partition Equal Subset Sum', 'M']],
  '2-D DP': [['Unique Paths', 'M'], ['Longest Common Subsequence', 'M'], ['Best Time to Buy and Sell Stock with Cooldown', 'M'], ['Coin Change II', 'M'], ['Target Sum', 'M'], ['Interleaving String', 'M'], ['Longest Increasing Path in a Matrix', 'H'], ['Distinct Subsequences', 'H'], ['Edit Distance', 'M'], ['Burst Balloons', 'H'], ['Regular Expression Matching', 'H']],
  Greedy: [['Maximum Subarray', 'M'], ['Jump Game', 'M'], ['Jump Game II', 'M'], ['Gas Station', 'M'], ['Hand of Straights', 'M'], ['Merge Triplets to Form Target Triplet', 'M'], ['Partition Labels', 'M'], ['Valid Parenthesis String', 'M']],
  Intervals: [['Insert Interval', 'M'], ['Merge Intervals', 'M'], ['Non-overlapping Intervals', 'M'], ['Meeting Rooms', 'E'], ['Meeting Rooms II', 'M'], ['Minimum Interval to Include Each Query', 'H']],
  'Math & Geometry': [['Rotate Image', 'M'], ['Spiral Matrix', 'M'], ['Set Matrix Zeroes', 'M'], ['Happy Number', 'E'], ['Plus One', 'E'], ['Pow(x, n)', 'M'], ['Multiply Strings', 'M'], ['Detect Squares', 'M']],
  'Bit Manipulation': [['Single Number', 'E'], ['Number of 1 Bits', 'E'], ['Counting Bits', 'E'], ['Reverse Bits', 'E'], ['Missing Number', 'E'], ['Sum of Two Integers', 'M'], ['Reverse Integer', 'M']],
}

/* PLACEHOLDER membership for the 75 list — replace with the real
   NeetCode 75 list from neetcode.io when the backend seeds `list_items`. */
const NC75 = new Set([
  'Two Sum', 'Best Time to Buy and Sell Stock', 'Contains Duplicate', 'Product of Array Except Self', 'Maximum Subarray', 'Maximum Product Subarray',
  'Find Minimum in Rotated Sorted Array', 'Search in Rotated Sorted Array', '3Sum', 'Container With Most Water', 'Sum of Two Integers', 'Number of 1 Bits',
  'Counting Bits', 'Missing Number', 'Reverse Bits', 'Climbing Stairs', 'Coin Change', 'Longest Increasing Subsequence', 'Longest Common Subsequence',
  'Word Break', 'Combination Sum', 'House Robber', 'House Robber II', 'Decode Ways', 'Unique Paths', 'Jump Game', 'Clone Graph', 'Course Schedule',
  'Pacific Atlantic Water Flow', 'Number of Islands', 'Longest Consecutive Sequence', 'Alien Dictionary', 'Graph Valid Tree',
  'Number of Connected Components in an Undirected Graph', 'Insert Interval', 'Merge Intervals', 'Non-overlapping Intervals', 'Meeting Rooms',
  'Meeting Rooms II', 'Reverse Linked List', 'Linked List Cycle', 'Merge Two Sorted Lists', 'Merge k Sorted Lists', 'Remove Nth Node From End of List',
  'Reorder List', 'Set Matrix Zeroes', 'Spiral Matrix', 'Rotate Image', 'Word Search', 'Longest Substring Without Repeating Characters',
  'Longest Repeating Character Replacement', 'Minimum Window Substring', 'Valid Anagram', 'Group Anagrams', 'Valid Parentheses', 'Valid Palindrome',
  'Longest Palindromic Substring', 'Palindromic Substrings', 'Encode and Decode Strings', 'Maximum Depth of Binary Tree', 'Same Tree', 'Invert Binary Tree',
  'Binary Tree Maximum Path Sum', 'Binary Tree Level Order Traversal', 'Serialize and Deserialize Binary Tree', 'Subtree of Another Tree',
  'Construct Binary Tree from Preorder and Inorder Traversal', 'Validate Binary Search Tree', 'Kth Smallest Element in a BST',
  'Lowest Common Ancestor of a Binary Search Tree', 'Implement Trie (Prefix Tree)', 'Design Add and Search Words Data Structure', 'Word Search II',
  'Top K Frequent Elements', 'Find Median from Data Stream',
])

/* Deterministic pseudo-random so the mock progress is stable between reloads. */
const rand = (seed) => {
  let s = seed
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280)
}
const rng = rand(42)

export const PATTERNS = Object.keys(RAW)
export const PROBLEMS = []
let n = 0
for (const pattern of PATTERNS) {
  RAW[pattern].forEach(([title, d], i) => {
    n++
    const r = rng()
    const early = PATTERNS.indexOf(pattern) < 4
    const status = early ? (r < 0.78 ? 'solved' : r < 0.9 ? 'attempted' : 'todo') : r < 0.22 ? 'solved' : r < 0.32 ? 'attempted' : 'todo'
    PROBLEMS.push({
      id: n,
      title,
      slug: slugify(title),
      pattern,
      difficulty: { E: 'Easy', M: 'Medium', H: 'Hard' }[d],
      nc75: NC75.has(title),
      status,
      hints: status === 'todo' ? 0 : Math.floor(rng() * 4),
      assisted: status === 'solved' && rng() < 0.12,
      lastTried: status === 'todo' ? null : `${1 + Math.floor(rng() * 40)}d ago`,
      order: i,
    })
  })
}
// keep the hero problem in a known state for the demo
const hero = PROBLEMS.find((p) => p.slug === 'longest-substring-without-repeating-characters')
Object.assign(hero, { status: 'attempted', hints: 2, lastTried: 'now' })

export const HERO_SLUG = hero.slug
export const lcUrl = (slug) => `https://leetcode.com/problems/${slug}/`
export const byPattern = (list) => PATTERNS.map((p) => ({ pattern: p, items: list.filter((x) => x.pattern === p) })).filter((g) => g.items.length)
export const stats = (list) => {
  const solved = list.filter((p) => p.status === 'solved').length
  return { solved, total: list.length, attempted: list.filter((p) => p.status === 'attempted').length, pct: list.length ? solved / list.length : 0 }
}

/* ---------- user ---------- */
export const DEFAULT_USER = {
  username: 'nightowl_dev',
  avatar: { bg: 0, skin: 1, hair: 2, hairColor: 0, eyes: 0, mouth: 0, acc: 0 },
  joined: 'Sep 2026',
  streak: 12,
  bestStreak: 19,
  provider: 'groq',
  keyLast4: '7f3a',
  keyMode: 'session',
}
export const TAKEN = new Set(['admin', 'api', 'root', 'support', 'crucible', 'neetcode', 'raj', 'coder', 'test', 'nightowl', 'alice', 'bob', 'dev'])
export const RESERVED = new Set(['admin', 'api', 'root', 'support', 'crucible', 'settings', 'login', 'signin', 'u', 'run', 'help'])

/* ---------- activity (16 weeks) ---------- */
const r2 = rand(7)
export const ACTIVITY = Array.from({ length: 16 * 7 }, (_, i) => {
  const v = r2()
  const recent = i > 16 * 7 - 14
  return recent ? 1 + Math.floor(v * 4) : v < 0.35 ? 0 : Math.floor(v * 5)
})

/* ---------- hint history ---------- */
export const HINT_SESSIONS = [
  { id: 'h1', slug: HERO_SLUG, when: 'Today, 00:41', levels: 2, outcome: 'solved', ce: '"abba"', text: 'On "abba", follow left when you reach the last "a". Can the left edge of a sliding window ever move backward?', tag: 'window.monotone.left_nondecreasing' },
  { id: 'h2', slug: 'minimum-window-substring', when: '3 weeks ago', levels: 3, outcome: 'solved', ce: 's="aab", t="ab"', text: 'Your shrink step uses `if`. After one removal, is the window still valid? What should keep shrinking it?', tag: 'window.drain.while_not_if' },
  { id: 'h3', slug: 'daily-temperatures', when: '4 weeks ago', levels: 1, outcome: 'solved', ce: '[3, 1, 2]', text: 'Which days are still waiting for a warmer one when you reach index 2? Does your stack keep all of them?', tag: 'stack.content.unresolved_only' },
  { id: 'h4', slug: 'permutation-in-string', when: '5 weeks ago', levels: 5, outcome: 'assisted', ce: 's1="ab", s2="ba"', text: 'Reference solution revealed after level 4.', tag: 'window.validity.count_match' },
  { id: 'h5', slug: 'coin-change', when: '6 weeks ago', levels: 2, outcome: 'open', ce: 'coins=[2], amount=3', text: 'What does dp[3] hold when no combination reaches 3? Is 0 a safe value for "impossible"?', tag: 'dp.base.initialized' },
  { id: 'h6', slug: 'longest-repeating-character-replacement', when: '7 weeks ago', levels: 2, outcome: 'solved', ce: '"AABA", k=0', text: 'When the window becomes invalid, move left by one. Does your loop move it further than that?', tag: 'window.monotone.left_nondecreasing' },
]

/* ---------- blind spots (memory clusters) ---------- */
export const BLIND_SPOTS = [
  {
    id: 'b1', name: 'Left pointer moves backward', tag: 'window.monotone.left_nondecreasing', pattern: 'Sliding Window', strength: 0.92, state: 'active',
    occurrences: [
      { slug: 'longest-repeating-character-replacement', when: '7 weeks ago' },
      { slug: 'minimum-window-substring', when: '3 weeks ago' },
      { slug: HERO_SLUG, when: 'today' },
    ],
    lesson: 'Your window jumps its left edge to a stored index without checking that index is ahead of the current left.',
    drill: 'permutation-in-string',
  },
  {
    id: 'b2', name: 'Shrinks with if where while was needed', tag: 'window.drain.while_not_if', pattern: 'Sliding Window', strength: 0.55, state: 'active',
    occurrences: [{ slug: 'minimum-window-substring', when: '3 weeks ago' }, { slug: 'sliding-window-maximum', when: '5 weeks ago' }],
    lesson: 'One removal is not always enough to restore the window. Keep shrinking until the rule holds again.',
    drill: 'longest-repeating-character-replacement',
  },
  {
    id: 'b3', name: 'Stack keeps resolved items', tag: 'stack.content.unresolved_only', pattern: 'Stack', strength: 0.31, state: 'fading',
    occurrences: [{ slug: 'daily-temperatures', when: '4 weeks ago' }, { slug: 'car-fleet', when: '9 weeks ago' }],
    lesson: 'Items that already found their answer stay on your stack and get matched again.',
    drill: 'largest-rectangle-in-histogram',
  },
]

/* ---------- curated note (original text, written for Crucible) ---------- */
export const NOTES = {
  [HERO_SLUG]: {
    summary: 'Given a string, find the length of the longest stretch of consecutive characters in which no character appears twice.',
    pattern: 'Sliding window — the answer is a contiguous range, and validity ("no repeats") only breaks when the window grows on the right.',
    insight: 'Remember where each character was last seen. When the incoming character is already inside the window, jump the left edge just past its previous position — but never move it backward.',
    invariant: { text: 'The window s[left:right+1] never contains a repeated character.', code: 'len(set(s[left:right+1])) == right - left + 1' },
    approach: [
      'Keep a map last[c] = most recent index of c, and a left edge starting at 0.',
      'For each right index, if c was seen at or after left, set left = last[c] + 1.',
      'Record last[c] = right, then update best with the window size right - left + 1.',
    ],
    complexity: 'O(n) time, O(min(n, alphabet)) space.',
    edges: ['Empty string → 0', 'All the same character → 1', 'No repeats at all → len(s)', 'A repeat that is outside the current window ("abba")'],
    mistakes: [
      { tag: 'window.monotone.left_nondecreasing', title: 'Left edge moves backward', symptom: 'Answer too large on inputs where an old repeat sits outside the window.', ce: '"abba" → returns 3, expected 2' },
      { tag: 'window.bounds.off_by_one', title: 'Window size off by one', symptom: 'Uses right - left instead of right - left + 1.', ce: '"a" → returns 0, expected 1' },
      { tag: 'state.update_order', title: 'Updates last[c] before checking it', symptom: 'Every character looks like a repeat of itself.', ce: '"ab" → returns 1, expected 2' },
    ],
    related: ['longest-repeating-character-replacement', 'permutation-in-string', 'minimum-window-substring'],
  },
}

export const PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini', pkg: 'langchain-google-genai', hint: 'Starts with AQ. (older keys: AIza…)', color: '#2443b8' },
  { id: 'groq', name: 'Groq', pkg: 'langchain-groq', hint: 'Starts with gsk_…', color: '#121214' },
  { id: 'anthropic', name: 'Anthropic Claude', pkg: 'langchain-anthropic', hint: 'Starts with sk-ant-…', color: '#9db0ff' },
  { id: 'openai', name: 'OpenAI', pkg: 'langchain-openai', hint: 'Starts with sk-…', color: '#c8372d' },
]

export const findProblem = (slug) => PROBLEMS.find((p) => p.slug === slug)

/* API rows (/questions) -> the same shape as the sample PROBLEMS, so pages render either. */
export const fromRows = (rows, ago) => rows.map((r) => ({
  id: r.position, title: r.title, slug: r.slug, pattern: r.pattern, difficulty: r.difficulty, nc75: r.in_nc75,
  status: r.status, hints: r.hints_used, assisted: false, lastTried: ago(r.last_attempt_at), published: r.published,
}))
