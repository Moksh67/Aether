import {
  buildUntrustedMemoryContextBlock,
  normalizeComparisonText,
} from './memoryPrivacy.js';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'could', 'did', 'do', 'does',
  'for', 'from', 'had', 'has', 'have', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of',
  'on', 'or', 'please', 'said', 'say', 'should', 'tell', 'that', 'the', 'this', 'to',
  'want', 'wanted', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why',
  'with', 'would', 'you', 'your',
]);

const CATEGORY_CUES = [
  { category: 'Projects', terms: ['project', 'assistant', 'aether', 'app', 'desktop', 'electron', 'react', 'stack', 'tech', 'code', 'build'] },
  { category: 'Preferences', terms: ['prefer', 'preference', 'style', 'format', 'concise', 'short', 'brief', 'detailed', 'explain', 'explanation', 'answer', 'tone'] },
  { category: 'Education', terms: ['study', 'studying', 'learn', 'learning', 'language', 'assignment', 'homework', 'exam', 'course', 'class', 'school', 'college', 'programming'] },
  { category: 'Work', terms: ['work', 'job', 'office', 'career', 'role', 'team', 'company', 'client'] },
  { category: 'Goals', terms: ['goal', 'goals', 'aim', 'target', 'milestone', 'improve', 'roadmap'] },
  { category: 'Routines', terms: ['routine', 'habit', 'morning', 'evening', 'daily', 'schedule'] },
];

const RECALL_SIGNAL_RE =
  /\b(remember|recall|what\s+did\s+i|what\s+was\s+the|what\s+is\s+my|my\s+project|my\s+preference|my\s+assistant|how\s+should\s+i\s+improve)\b/i;

function tokenize(text) {
  return normalizeComparisonText(text)
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

function tokenMatches(queryToken, targetTokens, targetRawNorm) {
  if (targetTokens.has(queryToken)) return true;
  if (queryToken.length >= 4 && targetRawNorm.includes(queryToken)) return true;
  // Simple stem overlap (e.g. explanations <-> explanation, preferences <-> preference)
  const stem = queryToken.slice(0, Math.max(4, queryToken.length - 2));
  if (stem.length >= 4) {
    for (const t of targetTokens) {
      if (t.startsWith(stem) || queryToken.startsWith(t.slice(0, Math.max(4, t.length - 2)))) {
        return true;
      }
    }
  }
  return false;
}

export function createMemoryRetriever(memoryStore) {
  function inferBoostedCategories(tokens, rawPrompt) {
    const boosted = new Set();
    const lower = rawPrompt.toLowerCase();
    for (const cue of CATEGORY_CUES) {
      for (const term of cue.terms) {
        if (tokens.includes(term) || lower.includes(term)) {
          boosted.add(cue.category);
          break;
        }
      }
    }
    return boosted;
  }

  function retrieveRelevantMemories(
    prompt,
    { maxResults = 4, maxContextChars = 1200, minScore = 2.5 } = {}
  ) {
    if (typeof prompt !== 'string' || !prompt.trim()) {
      return { memories: [], contextBlock: '' };
    }

    const trimmed = prompt.trim();
    const tokens = tokenize(trimmed);
    const isExplicitRecall = RECALL_SIGNAL_RE.test(trimmed);

    // Skip trivial one-word greetings or pure math expressions
    if (tokens.length === 0 && !isExplicitRecall) {
      return { memories: [], contextBlock: '' };
    }
    if (/^\s*[\d\s+\-*/().=?]+\s*$/.test(trimmed)) {
      return { memories: [], contextBlock: '' };
    }

    const allActive = memoryStore.listMemories({ limit: 300 });
    if (allActive.length === 0) {
      return { memories: [], contextBlock: '' };
    }

    const boostedCategories = inferBoostedCategories(tokens, trimmed);
    const scored = [];

    for (const mem of allActive) {
      const titleNorm = normalizeComparisonText(mem.title);
      const contentNorm = normalizeComparisonText(mem.content);
      const titleTokens = new Set(tokenize(mem.title));
      const contentTokens = new Set(tokenize(mem.content));

      let score = 0;
      let keywordHits = 0;

      for (const qTok of tokens) {
        if (tokenMatches(qTok, titleTokens, titleNorm)) {
          score += 4.0;
          keywordHits += 1;
        } else if (tokenMatches(qTok, contentTokens, contentNorm)) {
          score += 2.6;
          keywordHits += 1;
        }
      }

      if (boostedCategories.has(mem.category)) {
        score += keywordHits > 0 || isExplicitRecall ? 3.0 : 1.5;
      }

      // Preference memories gently assist stylistic prompts ("how should i", "explain")
      if (
        mem.category === 'Preferences' &&
        /\b(explain|summarize|summary|answer|style|format)\b/i.test(trimmed)
      ) {
        score += 2.6;
      }

      if (mem.pinned && (keywordHits > 0 || boostedCategories.has(mem.category))) {
        score += 1.0;
      }

      const effectiveThreshold = isExplicitRecall && boostedCategories.size > 0 ? 2.0 : minScore;
      if (score >= effectiveThreshold) {
        scored.push({
          memory: mem,
          score,
          keywordHits,
        });
      }
    }

    if (scored.length === 0) {
      return { memories: [], contextBlock: '' };
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.memory.pinned !== b.memory.pinned) return a.memory.pinned ? -1 : 1;
      return (b.memory.updatedAt || 0) - (a.memory.updatedAt || 0);
    });

    const selected = [];
    let runningChars = 0;
    for (const entry of scored) {
      if (selected.length >= maxResults) break;
      const itemLen = (entry.memory.title?.length || 0) + (entry.memory.content?.length || 0) + 20;
      if (selected.length > 0 && runningChars + itemLen > maxContextChars) {
        break;
      }
      selected.push(entry.memory);
      runningChars += itemLen;
    }

    if (selected.length > 0) {
      memoryStore.touchAccessed(selected.map((m) => m.id));
    }

    return {
      memories: selected,
      contextBlock: buildUntrustedMemoryContextBlock(selected),
    };
  }

  return {
    retrieveRelevantMemories,
  };
}
