import { VocabItem } from '../types/vocab';
import { getTodayDateString } from '../utils/date';

export function createSampleVocabItems(): VocabItem[] {
  const today = getTodayDateString();
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'sample-drop-by',
      type: 'phrasal_verb',
      expression: 'drop by',
      meaning: '(잠깐) 들르다',
      nuance:
        '사전 약속 없이 가볍게 잠깐 방문할 때 주로 사용합니다. 뒤에 장소가 바로 오기도 하고 단독으로도 씁니다. (유사 표현: stop by, swing by)',
      examples: [
        {
          en: 'Feel free to drop by my office whenever you have a question.',
          ko: '질문 있을 때마다 언제든 편하게 내 사무실에 들러.',
        },
        {
          en: 'I might drop by your place on my way home tonight.',
          ko: '오늘 밤 집에 가는 길에 네 집에 잠깐 들를지도 몰라.',
        },
      ],
      quizSentence: 'Feel free to _____ my office whenever you have a question.',
      createdAt: nowIso,
      interval: 0,
      repetition: 0,
      easeFactor: 2.5,
      nextReviewDate: today,
    },
    {
      id: 'sample-come-close-to',
      type: 'idiom_phrase',
      expression: 'come close to',
      meaning: '~할 뻔하다, ~에 가까워지다',
      nuance:
        '전치사 to 뒤에는 반드시 동명사(-ing)나 명사가 옵니다. 아슬아슬하게 어떤 일이 벌어질 뻔했거나, 어떤 수준에 거의 도달했을 때 자주 씁니다.',
      examples: [
        {
          en: 'We might come close to missing our flight if traffic gets worse.',
          ko: '차가 더 막히면 우리 비행기를 놓칠 뻔할 수도 있어.',
        },
        {
          en: 'Nothing can come close to the taste of homemade pasta.',
          ko: '집에서 만든 파스타 맛에 견줄 만한 건 아무것도 없어.',
        },
      ],
      quizSentence: 'Nothing can _____ the taste of homemade pasta.',
      createdAt: nowIso,
      interval: 0,
      repetition: 0,
      easeFactor: 2.5,
      nextReviewDate: today,
    },
    {
      id: 'sample-lose-track-of-time',
      type: 'idiom_phrase',
      expression: 'lose track of time',
      meaning: '시간 가는 줄 모르다',
      nuance:
        '무언가에 푹 빠져서 시계를 보지 못하고 시간이 흐른 걸 놓쳤을 때 쓰는 아주 자연스러운 일상 표현입니다. (전치사 of 주의)',
      examples: [
        {
          en: 'I always lose track of time when I start reading a good mystery novel.',
          ko: '재밌는 추리 소설을 읽기 시작하면 항상 시간 가는 줄 몰라.',
        },
        {
          en: 'Sorry I am late—we got chatting and I completely lost track of time.',
          ko: '늦어서 미안해. 수다 떨다가 시간 가는 줄 완전히 몰랐어.',
        },
      ],
      quizSentence: 'I always _____ when I start reading a good mystery novel.',
      createdAt: nowIso,
      interval: 0,
      repetition: 0,
      easeFactor: 2.5,
      nextReviewDate: today,
    },
    {
      id: 'sample-sit-this-one-out',
      type: 'idiom_phrase',
      expression: 'sit this one out',
      meaning: '이번에는 빠지다, 이번엔 쉬다',
      nuance:
        '게임, 모임, 회식, 운동 등 특정 활동에 이번 차례만 참여하지 않고 쉬겠다고 정중하거나 가볍게 말할 때 자주 사용합니다.',
      examples: [
        {
          en: 'I am pretty exhausted today, so I think I will sit this one out.',
          ko: '오늘 너무 피곤해서 이번에는 나 빠질게.',
        },
        {
          en: 'You guys go ahead and play—I will sit this one out and watch.',
          ko: '너희 먼저 게임해. 난 이번 판은 쉬면서 구경할게.',
        },
      ],
      quizSentence: 'I am pretty exhausted today, so I think I will _____.',
      createdAt: nowIso,
      interval: 0,
      repetition: 0,
      easeFactor: 2.5,
      nextReviewDate: today,
    },
    {
      id: 'sample-could-really-use',
      type: 'idiom_phrase',
      expression: 'could really use',
      meaning: '~가 정말 필요하다, ~하면 정말 좋겠다',
      nuance:
        'I need보다 훨씬 부드럽고 원어민스러운 표현입니다. 휴식, 커피, 도움 등 지금 당장 절실하게 원하는 것을 자연스럽게 말할 때 씁니다.',
      examples: [
        {
          en: 'I could really use a strong cup of coffee right now.',
          ko: '지금 진한 커피 한 잔이 정말 간절해.',
        },
        {
          en: 'We could really use an extra pair of hands for this move.',
          ko: '이번 이사에는 일손이 하나 더 있으면 정말 좋겠어.',
        },
      ],
      quizSentence: 'I _____ a strong cup of coffee right now.',
      createdAt: nowIso,
      interval: 0,
      repetition: 0,
      easeFactor: 2.5,
      nextReviewDate: today,
    },
  ];
}
