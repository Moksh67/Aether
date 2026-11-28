import {
  containsSensitiveSecret,
  normalizeCategory,
  normalizeComparisonText,
  sanitizeMemoryText,
} from './memoryPrivacy.js';

const EXPLICIT_REMEMBER_PREFIX =
  /^(?:please\s+)?(?:remember(?:\s+that)?|don'?t\s+forget(?:\s+that)?|save(?:\s+this|\s+that)?\s+(?:to|in)\s+memory(?:\s+that)?|keep\s+in\s+mind(?:\s+that)?|note\s+that)\b/i;

const QUESTION_LEAD_RE =
  /^(?:what|who|where|when|why|how|which|do|does|did|can|could|would|should|is|are|was|were|have|has|tell\s+me)\b/i;

const SKIP_COMMAND_LEAD_RE =
  /^(?:open|launch|play|pause|stop|skip|next|previous|set|seek|add\s+(?:a\s+)?task|create\s+(?:a\s+)?(?:task|reminder|note)|remind\s+me|delete|remove|forget|pin|unpin|update|show|list|search|summarize|explain|rewrite)\b/i;

const EXTRACTION_RULES = [
  {
    category: 'Goals',
    title: 'Learning or personal goal',
    regex:
      /\b(?:i\s+(?:want|plan|hope|aim)\s+to\s+(?:learn|master|build|achieve)|my\s+goal\s+is)\s+(.{4,180})$/i,
    formatContent: (_match, raw) => {
      const normalized = raw
        .replace(/^i\s+/i, 'The user ')
        .replace(/^my\s+goal\s+is/i, "The user's goal is")
        .replace(/\.$/, '');
      return `${normalized}.`;
    },
    refineTitle: (raw) => (/\blearn\b/i.test(raw) ? 'Learning goal' : 'Personal goal'),
  },
  {
    category: 'Projects',
    title: 'Project details',
    regex:
      /\b(?:my\s+(?:main|primary|current|desktop\s+assistant)?\s*project(?:\s+is|\s+uses|\s+runs|\s+name)?|i(?:'m|\s+am)\s+building)\s+(.{4,180})$/i,
    formatContent: (_match, raw) => {
      const normalized = raw
        .replace(/^my\s+/i, "The user's ")
        .replace(/^i(?:'m|\s+am)\s+/i, 'The user is ')
        .replace(/\.$/, '');
      return `${normalized}.`;
    },
    refineTitle: (raw) => {
      if (/\b(?:called|named|is\s+[A-Z])\b/i.test(raw) && !/\buses\b/i.test(raw)) {
        return 'Main project';
      }
      if (/\b(?:uses|built\s+with|stack)\b/i.test(raw)) {
        return 'Project tech stack';
      }
      return 'Main project';
    },
  },
  {
    category: 'Education',
    title: 'Current coursework',
    regex:
      /\b(?:i(?:'m|\s+am)\s+(?:currently\s+)?(?:working\s+on|studying|taking|revising)|my\s+(?:assignment|homework|exam|course|major))\b(.{4,180})$/i,
    formatContent: (_match, raw) => {
      const normalized = raw
        .replace(/^i(?:'m|\s+am)\s+/i, 'The user is ')
        .replace(/^my\s+/i, "The user's ")
        .replace(/\.$/, '');
      return `${normalized}.`;
    },
    refineTitle: (raw) => {
      if (/\bassignment\b/i.test(raw)) return 'Current assignment';
      if (/\bexam\b/i.test(raw)) return 'Upcoming exam';
      return 'Education focus';
    },
  },
  {
    category: 'Work',
    title: 'Work context',
    regex: /\b(?:i\s+work\s+(?:at|as|on)|my\s+(?:job|role|workplace)\s+is)\s+(.{4,180})$/i,
    formatContent: (_match, raw) => {
      const normalized = raw
        .replace(/^i\s+/i, 'The user ')
        .replace(/^my\s+/i, "The user's ")
        .replace(/\.$/, '');
      return `${normalized}.`;
    },
    refineTitle: () => 'Work background',
  },
  {
    category: 'Routines',
    title: 'Daily routine',
    regex: /\b(?:every\s+(?:morning|evening|day|night)|my\s+(?:daily|morning|evening)\s+routine)\b(.{4,180})$/i,
    formatContent: (_match, raw) => {
      const normalized = raw
        .replace(/^my\s+/i, "The user's ")
        .replace(/\bi\b/gi, 'the user')
        .replace(/\.$/, '');
      return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}.`;
    },
    refineTitle: () => 'Daily routine',
  },
  {
    category: 'Preferences',
    title: 'Communication preference',
    regex:
      /^(?:i\s+(?:prefer|always\s+like)|my\s+preference\s+is|please\s+(?:keep\s+answers|give\s+me\s+short|explain\s+concisely))\s+(.{4,160})$/i,
    formatContent: (match, raw) => {
      const cleaned = raw
        .replace(/^(?:please\s+)?i\s+prefer\b/i, 'The user prefers')
        .replace(/^(?:please\s+)?i\s+(?:always\s+)?like\b/i, 'The user likes')
        .replace(/^(?:please\s+)?i\s+/i, 'The user ')
        .replace(/\.$/, '');
      if (/^the user\s/i.test(cleaned)) return `${cleaned}.`;
      return `The user prefers ${match[1].trim().replace(/\.$/, '')}.`;
    },
    refineTitle: (raw) => {
      if (/\b(?:concise|short|brief|detailed|bullet|simple)\b/i.test(raw)) {
        return 'Explanation preference';
      }
      return 'User preference';
    },
  },
];

function computeTokenOverlapRatio(a, b) {
  const tokensA = new Set(normalizeComparisonText(a).split(' ').filter((w) => w.length > 2));
  const tokensB = new Set(normalizeComparisonText(b).split(' ').filter((w) => w.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) shared += 1;
  }
  return shared / Math.min(tokensA.size, tokensB.size);
}

export function isExplicitRememberRequest(prompt) {
  if (typeof prompt !== 'string') return false;
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.endsWith('?') || QUESTION_LEAD_RE.test(trimmed)) {
    return false;
  }
  return EXPLICIT_REMEMBER_PREFIX.test(trimmed);
}

export function validateExtractedCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, error: 'Memory candidate must be an object.' };
  }

  const title = sanitizeMemoryText(candidate.title, 120);
  const content = sanitizeMemoryText(candidate.content, 1000);
  const category = normalizeCategory(candidate.category || 'General', null);

  if (!title || title.length < 3) {
    return { ok: false, error: 'Memory candidate title is too short or missing.' };
  }
  if (!content || content.length < 6) {
    return { ok: false, error: 'Memory candidate content is too short or missing.' };
  }
  if (!category) {
    return { ok: false, error: 'Invalid memory candidate category.' };
  }
  if (containsSensitiveSecret(title) || containsSensitiveSecret(content)) {
    return {
      ok: false,
      error: 'Sensitive credentials or financial secrets are excluded from memory.',
    };
  }

  return {
    ok: true,
    candidate: { title, content, category },
  };
}

export function createMemoryExtractor({ db = null } = {}) {
  const dismissedFingerprints = new Set();

  if (db) {
    try {
      const row = db
        .prepare('SELECT value FROM app_meta WHERE key = ?')
        .get('dismissed_memory_fingerprints_v1');
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string') dismissedFingerprints.add(item);
          }
        }
      }
    } catch {
      // Ignore corrupt meta state
    }
  }

  function persistDismissed() {
    if (!db) return;
    try {
      const trimmed = Array.from(dismissedFingerprints).slice(-200);
      db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
        'dismissed_memory_fingerprints_v1',
        JSON.stringify(trimmed)
      );
    } catch {
      // ignore
    }
  }

  function makeFingerprint(candidate) {
    return `${normalizeComparisonText(candidate.category)}::${normalizeComparisonText(candidate.content)}`;
  }

  function isDuplicateOrDismissed(candidate, existingMemories = []) {
    const fp = makeFingerprint(candidate);
    if (dismissedFingerprints.has(fp)) return true;

    const normContent = normalizeComparisonText(candidate.content);
    for (const mem of existingMemories) {
      const existingNorm = normalizeComparisonText(mem.content);
      if (existingNorm === normContent) return true;
      if (computeTokenOverlapRatio(candidate.content, mem.content) >= 0.78) {
        return true;
      }
    }
    return false;
  }

  function dismissCandidate(candidate) {
    const validated = validateExtractedCandidate(candidate);
    if (!validated.ok) return { ok: false, error: validated.error };
    dismissedFingerprints.add(makeFingerprint(validated.candidate));
    persistDismissed();
    return { ok: true };
  }

  function extractExplicitRememberCandidate(prompt) {
    const clean = sanitizeMemoryText(prompt, 500);
    if (!isExplicitRememberRequest(clean)) return null;

    let body = clean
      .replace(EXPLICIT_REMEMBER_PREFIX, '')
      .replace(/^[:,\s-]+/, '')
      .trim();
    if (!body || body.length < 4 || containsSensitiveSecret(clean)) {
      return null;
    }

    let category = 'General';
    let title = 'Saved note';
    for (const rule of EXTRACTION_RULES) {
      if (rule.regex.test(body)) {
        category = rule.category;
        title = rule.refineTitle ? rule.refineTitle(body) : rule.title;
        break;
      }
    }

    if (category === 'General') {
      if (/\b(prefer|like|hate|dislike|concise|brief|tone)\b/i.test(body)) {
        category = 'Preferences';
        title = 'User preference';
      } else if (/\b(project|app|repo|electron|react|build)\b/i.test(body)) {
        category = 'Projects';
        title = 'Project info';
      } else if (/\b(study|exam|assignment|course|class|learn)\b/i.test(body)) {
        category = 'Education';
        title = 'Education note';
      } else if (/\b(work|job|company|office)\b/i.test(body)) {
        category = 'Work';
        title = 'Work info';
      } else if (/\b(goal|plan|want to|target)\b/i.test(body)) {
        category = 'Goals';
        title = 'Personal goal';
      }
    }

    const content = body
      .replace(/^that\s+/i, '')
      .replace(/\bmy\b/gi, "the user's")
      .replace(/\bi(?:'m|\s+am)\b/gi, 'the user is')
      .replace(/\bi\b/gi, 'the user');
    const formattedContent = `${content.charAt(0).toUpperCase()}${content.slice(1).replace(/\.$/, '')}.`;

    const check = validateExtractedCandidate({
      title,
      content: formattedContent,
      category,
    });
    return check.ok ? check.candidate : null;
  }

  function evaluateSuggestionCandidate({ prompt, existingMemories = [] }) {
    const clean = sanitizeMemoryText(prompt, 600);
    if (!clean || clean.length < 12 || clean.length > 280) return null;
    if (clean.endsWith('?') || QUESTION_LEAD_RE.test(clean)) return null;
    if (isExplicitRememberRequest(clean) || SKIP_COMMAND_LEAD_RE.test(clean)) return null;
    if (containsSensitiveSecret(clean)) return null;

    for (const rule of EXTRACTION_RULES) {
      const match = rule.regex.exec(clean);
      if (!match) continue;

      const candidateRaw = {
        title: rule.refineTitle ? rule.refineTitle(clean) : rule.title,
        content: rule.formatContent(match, clean),
        category: rule.category,
      };

      const check = validateExtractedCandidate(candidateRaw);
      if (!check.ok) return null;
      if (isDuplicateOrDismissed(check.candidate, existingMemories)) {
        return null;
      }

      return {
        suggestionId: `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...check.candidate,
      };
    }

    return null;
  }

  async function extractCandidateWithModel({ prompt, callModelJson }) {
    if (typeof callModelJson !== 'function') {
      return { ok: false, error: 'Model extractor callback unavailable.' };
    }
    const clean = sanitizeMemoryText(prompt, 500);
    if (!clean || containsSensitiveSecret(clean)) {
      return { ok: false, error: 'Input contains sensitive secrets or is empty.' };
    }

    const raw = await callModelJson(clean);
    if (!raw || raw.shouldSave !== true) {
      return { ok: false, skipped: true };
    }
    return validateExtractedCandidate({
      title: raw.title,
      content: raw.content,
      category: raw.category,
    });
  }

  return {
    isExplicitRememberRequest,
    extractExplicitRememberCandidate,
    evaluateSuggestionCandidate,
    dismissCandidate,
    validateExtractedCandidate,
    extractCandidateWithModel,
  };
}
