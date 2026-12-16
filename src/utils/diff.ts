export interface DiffSegment {
  char: string;
  status: 'match' | 'wrong' | 'missing';
}

export interface TypingComparisonResult {
  isCorrect: boolean;
  normalizedInput: string;
  normalizedTarget: string;
  inputFeedback: DiffSegment[];
  targetFeedback: DiffSegment[];
}

export function normalizeAnswer(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * Compares user input against the target expression (case-insensitive, trimmed)
 * and produces character-level diff feedback using LCS so spelling mistakes
 * are visually highlighted clearly.
 */
export function compareTypingAnswer(
  rawInput: string,
  rawTarget: string
): TypingComparisonResult {
  const normalizedInput = normalizeAnswer(rawInput);
  const normalizedTarget = normalizeAnswer(rawTarget);

  const lowerInput = normalizedInput.toLowerCase();
  const lowerTarget = normalizedTarget.toLowerCase();

  if (lowerInput === lowerTarget) {
    return {
      isCorrect: true,
      normalizedInput,
      normalizedTarget,
      inputFeedback: [...normalizedInput].map((char) => ({ char, status: 'match' })),
      targetFeedback: [...normalizedTarget].map((char) => ({ char, status: 'match' })),
    };
  }

  const m = lowerInput.length;
  const n = lowerTarget.length;

  // Build LCS table
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (lowerInput[i] === lowerTarget[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const inputFeedback: DiffSegment[] = [];
  const targetFeedback: DiffSegment[] = [];

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (lowerInput[i] === lowerTarget[j]) {
      inputFeedback.push({ char: normalizedInput[i], status: 'match' });
      targetFeedback.push({ char: normalizedTarget[j], status: 'match' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      inputFeedback.push({ char: normalizedInput[i], status: 'wrong' });
      i++;
    } else {
      targetFeedback.push({ char: normalizedTarget[j], status: 'missing' });
      j++;
    }
  }

  while (i < m) {
    inputFeedback.push({ char: normalizedInput[i], status: 'wrong' });
    i++;
  }
  while (j < n) {
    targetFeedback.push({ char: normalizedTarget[j], status: 'missing' });
    j++;
  }

  return {
    isCorrect: false,
    normalizedInput,
    normalizedTarget,
    inputFeedback,
    targetFeedback,
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Generates a blanked quiz sentence from an example sentence and target expression.
 */
export function generateQuizSentence(expression: string, exampleEn?: string): string {
  const cleanExpr = normalizeAnswer(expression);
  if (!exampleEn || !exampleEn.trim()) {
    return cleanExpr ? `Complete the expression: _____` : '_____';
  }

  if (!cleanExpr) {
    return exampleEn;
  }

  // Try direct case-insensitive replacement first
  const directRegex = new RegExp(escapeRegExp(cleanExpr), 'i');
  if (directRegex.test(exampleEn)) {
    return exampleEn.replace(directRegex, '_____');
  }

  // Try matching inflected first verb (e.g., "drop by" matching "dropped by", "lose track" matching "lost track")
  const tokens = cleanExpr.split(' ');
  if (tokens.length >= 2) {
    const rest = tokens.slice(1).map(escapeRegExp).join('\\s+');
    const flexRegex = new RegExp(`\\b[a-zA-Z']+\\s+${rest}\\b`, 'i');
    if (flexRegex.test(exampleEn)) {
      return exampleEn.replace(flexRegex, '_____');
    }
  }

  return `${exampleEn} (_____ )`;
}
