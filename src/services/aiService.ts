import { DEFAULT_VOCAB_TYPE, VocabExample, VocabType } from '../types/vocab';
import { generateQuizSentence } from '../utils/diff';

export interface AIAutoFillRequest {
  expression?: string;
  meaning?: string;
}

export interface AIAutoFillResponse {
  type: VocabType;
  expression: string;
  meaning: string;
  nuance: string;
  examples: VocabExample[];
  quizSentence: string;
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function isGeminiConfigured(): boolean {
  const key = import.meta.env.VITE_GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'your_gemini_api_key_here');
}

function sanitizeVocabType(value: unknown, fallback: VocabType): VocabType {
  if (value === 'word' || value === 'phrasal_verb' || value === 'idiom_phrase') {
    return value;
  }
  return fallback;
}

/**
 * Calls Google Gemini API (gemini-3.5-flash-lite) to auto-complete vocabulary details
 * from either an English expression or a Korean meaning.
 */
export async function generateVocabWithAI(
  request: AIAutoFillRequest
): Promise<AIAutoFillResponse> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error(
      'Gemini API 키가 설정되지 않았습니다. 프로젝트 루트의 .env 파일에 VITE_GEMINI_API_KEY를 설정한 뒤 개발 서버를 재시작해 주세요. (API 키 없이도 직접 입력하여 등록할 수 있습니다.)'
    );
  }

  const expression = request.expression?.trim() ?? '';
  const meaning = request.meaning?.trim() ?? '';

  if (!expression && !meaning) {
    throw new Error('AI 자동 채우기를 사용하려면 영어 표현이나 한글 뜻 중 하나 이상을 입력해 주세요.');
  }

  const prompt = `당신은 한국인을 위한 실용 영어 학습 코치입니다.
사용자가 입력한 정보를 바탕으로 자연스러운 원어민 영어 학습 카드 데이터를 JSON으로 생성해 주세요.

입력 정보:
- 영어 표현: ${expression || '(비어 있음 — 한글 뜻에 가장 자연스러운 원어민 영어 표현을 제안해 주세요)'}
- 한글 뜻: ${meaning || '(비어 있음 — 영어 표현의 가장 자연스럽고 실용적인 한국어 뜻을 작성해 주세요)'}

작성 규칙:
1. type은 반드시 "word"(단일 단어), "phrasal_verb"(동사+전치사/부사 구동사), "idiom_phrase"(관용구·자주 쓰는 구문·문장) 중 하나로 정확히 분류하세요.
2. expression은 자연스러운 기본형 영어 표현으로 작성하세요.
3. meaning은 핵심 의미가 한눈에 들어오도록 간결하고 자연스러운 한국어로 작성하세요.
4. nuance는 한국어로 2~3문장 이내로 뉘앙스, 주로 쓰이는 상황, 주의할 전치사/문법 포인트, 유사 표현과의 차이를 설명하세요.
5. examples는 원어민이 일상이나 직장에서 실제로 자주 쓰는 자연스러운 예문 정확히 2개(en, ko)를 작성하세요. 첫 번째 예문에는 가능하면 expression이 기본형 그대로 들어가도록 써 주세요.
6. quizSentence는 첫 번째 예문(또는 두 번째 예문)에서 핵심 expression 부분만 정확히 "_____"로 치환한 영어 빈칸 퀴즈 문장입니다.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              type: {
                type: 'STRING',
                enum: ['word', 'phrasal_verb', 'idiom_phrase'],
              },
              expression: { type: 'STRING' },
              meaning: { type: 'STRING' },
              nuance: { type: 'STRING' },
              examples: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    en: { type: 'STRING' },
                    ko: { type: 'STRING' },
                  },
                  required: ['en', 'ko'],
                },
              },
              quizSentence: { type: 'STRING' },
            },
            required: ['type', 'expression', 'meaning', 'nuance', 'examples', 'quizSentence'],
          },
        },
      }),
    });
  } catch {
    throw new Error('네트워크 오류로 Gemini API에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.');
  }

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      errorDetail = errJson.error?.message ? ` (${errJson.error.message})` : '';
    } catch {
      // ignore parse failure
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(`Gemini API 인증에 실패했습니다. API 키를 확인해 주세요.${errorDetail}`);
    }
    if (response.status === 429) {
      throw new Error(`Gemini API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.${errorDetail}`);
    }
    throw new Error(`Gemini API 요청 중 오류가 발생했습니다 (HTTP ${response.status}).${errorDetail}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API로부터 유효한 응답을 받지 못했습니다. 다시 시도해 주세요.');
  }

  let parsed: Partial<AIAutoFillResponse>;
  try {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned) as Partial<AIAutoFillResponse>;
  } catch {
    throw new Error('AI 응답을 JSON으로 해석하는 데 실패했습니다. 다시 시도해 주세요.');
  }

  const finalExpression = (parsed.expression ?? expression).trim();
  const finalMeaning = (parsed.meaning ?? meaning).trim();
  const rawExamples = Array.isArray(parsed.examples) ? parsed.examples : [];
  const examples: VocabExample[] = [
    {
      en: String(rawExamples[0]?.en ?? '').trim(),
      ko: String(rawExamples[0]?.ko ?? '').trim(),
    },
    {
      en: String(rawExamples[1]?.en ?? '').trim(),
      ko: String(rawExamples[1]?.ko ?? '').trim(),
    },
  ];

  const quizSentence =
    parsed.quizSentence && parsed.quizSentence.includes('_____')
      ? parsed.quizSentence.trim()
      : generateQuizSentence(finalExpression, examples[0].en);

  return {
    type: sanitizeVocabType(parsed.type, DEFAULT_VOCAB_TYPE),
    expression: finalExpression,
    meaning: finalMeaning,
    nuance: String(parsed.nuance ?? '').trim(),
    examples,
    quizSentence,
  };
}
