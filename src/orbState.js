export function getOrbState({ isGenerating, isListening, isRecording, isTranscribing, lastMessage }) {
  if (isRecording) return 'listening';
  if (isTranscribing) return 'thinking';
  if (isGenerating) {
    return lastMessage?.streaming && lastMessage?.content ? 'speaking' : 'thinking';
  }
  return isListening ? 'listening' : 'idle';
}
