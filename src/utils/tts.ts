/**
 * Browser SpeechSynthesis (TTS) helper for en-US pronunciation.
 */
export function isTTSSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function selectEnglishVoice(): SpeechSynthesisVoice | null {
  if (!isTTSSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Prefer natural en-US voices
  const preferredNames = ['Google US English', 'Samantha', 'Microsoft Aria', 'Microsoft Jenny', 'Alex'];
  for (const name of preferredNames) {
    const found = voices.find((v) => v.name.includes(name) && v.lang.startsWith('en'));
    if (found) return found;
  }

  const enUS = voices.find((v) => v.lang === 'en-US' || v.lang === 'en_US');
  if (enUS) return enUS;

  return voices.find((v) => v.lang.startsWith('en')) ?? null;
}

export function speakEnglish(
  text: string,
  options?: {
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
  }
): void {
  if (!isTTSSupported() || !text.trim()) {
    options?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = options?.rate ?? 0.96;
  utterance.pitch = 1;

  const voice = selectEnglishVoice();
  if (voice) {
    utterance.voice = voice;
  }

  utterance.onstart = () => options?.onStart?.();
  utterance.onend = () => options?.onEnd?.();
  utterance.onerror = () => options?.onEnd?.();

  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (isTTSSupported()) {
    window.speechSynthesis.cancel();
  }
}
