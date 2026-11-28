import { useCallback, useEffect, useState } from 'react';
import { FloatingOrb } from './components/FloatingOrb.jsx';
import { AssistantPanel } from './components/AssistantPanel.jsx';
import { useAssistantChat } from './hooks/useAssistantChat.js';
import { useProductivity } from './hooks/useProductivity.js';
import { useMusicPlayer } from './hooks/useMusicPlayer.js';
import { useDesktopTools } from './hooks/useDesktopTools.js';
import { useMemory } from './hooks/useMemory.js';
import { useVoiceRecorder } from './hooks/useVoiceRecorder.js';
import { useSpeechTranscription } from './hooks/useSpeechTranscription.js';
import { getOrbState } from './orbState.js';
import {
  acceleratorsMatch,
  DEFAULT_PUSH_TO_TALK_SHORTCUT,
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  isValidKeyboardAccelerator,
} from './utils/keyboardShortcut.js';

const FALLBACK_STATE = {
  expanded: false,
  isCollapsing: false,
  inOrbWindow: true,
  alwaysOnTop: true,
  anchorOrigin: 'bottom-right',
  orbOffset: { x: 328, y: 488 },
  shortcut: {
    accelerator: 'CommandOrControl+Shift+Space',
    registered: false,
    error: null,
  },
  selectedTextShortcut: {
    accelerator: DEFAULT_SELECTED_TEXT_SHORTCUT,
    registered: false,
    error: null,
  },
};

export default function App() {
  const [appState, setAppState] = useState(FALLBACK_STATE);
  const [activeTab, setActiveTab] = useState('chat');
  const [selectedTextRequest, setSelectedTextRequest] = useState(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const [pushToTalkShortcut, setPushToTalkShortcut] = useState(() => {
    const stored = window.localStorage.getItem('aether.pushToTalkShortcut');
    if (stored === null) return DEFAULT_PUSH_TO_TALK_SHORTCUT;
    return stored === '' || isValidKeyboardAccelerator(stored)
      ? stored
      : DEFAULT_PUSH_TO_TALK_SHORTCUT;
  });

  const chat = useAssistantChat();
  const transcription = useSpeechTranscription();
  const handleTabChange = useCallback(
    (tab) => {
      setActiveTab(tab);
      if (tab !== 'chat') {
        setComposerFocused(false);
        void transcription.discard();
      }
    },
    [transcription.discard]
  );
  const handleOpenReminderTab = useCallback(() => {
    handleTabChange('reminders');
  }, [handleTabChange]);
  const productivity = useProductivity({ onOpenReminderTab: handleOpenReminderTab });
  const music = useMusicPlayer();
  const desktop = useDesktopTools({ onNavigateTab: handleTabChange });
  const memory = useMemory();
  const voice = useVoiceRecorder({
    shortcut: pushToTalkShortcut,
    enabled: appState.expanded && !appState.isCollapsing && activeTab === 'chat',
  });

  useEffect(() => {
    const unsubscribe = window.assistantAPI?.onSelectedTextRequest?.((request) => {
      if (import.meta.env.DEV) {
        console.info('[SelectedTextAssistant] Renderer received request.', {
          requestId: request?.requestId,
          ok: request?.ok === true,
          empty: request?.empty === true,
          charCount: Number.isSafeInteger(request?.charCount) ? request.charCount : null,
        });
      }
      setActiveTab('chat');
      setComposerFocused(false);
      setSelectedTextRequest(request);
    });
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    if (!voice.recording) return;
    const recording = voice.recording;
    voice.discard();
    void transcription.transcribe(recording);
  }, [voice.recording, voice.discard, transcription.transcribe]);

  useEffect(() => {
    let mounted = true;
    const api = window.assistantAPI;
    if (!api) return undefined;

    api
      .getState()
      .then((initial) => {
        if (mounted && initial) {
          setAppState(initial);
        }
      })
      .catch((error) => {
        console.error('[App] Failed to read initial assistant state:', error);
      });

    const unsubscribe = api.onStateChange((nextState) => {
      if (mounted && nextState) {
        setAppState(nextState);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Global guard preventing Chromium from navigating or opening dropped files
  useEffect(() => {
    const preventDefaultDrop = (event) => {
      event.preventDefault();
    };
    window.addEventListener('dragover', preventDefaultDrop);
    window.addEventListener('drop', preventDefaultDrop);
    return () => {
      window.removeEventListener('dragover', preventDefaultDrop);
      window.removeEventListener('drop', preventDefaultDrop);
    };
  }, []);

  const handleExpand = useCallback(() => {
    window.assistantAPI?.expand();
  }, []);

  const handleCollapse = useCallback(() => {
    setComposerFocused(false);
    voice.cancel();
    void transcription.discard();
    window.assistantAPI?.collapse();
  }, [voice.cancel, transcription.discard]);

  const handleOrbDropFiles = useCallback(
    async (fileList) => {
      setActiveTab('chat');
      await chat.attachDroppedFiles(fileList);
      await window.assistantAPI?.expand();
    },
    [chat]
  );

  const handleSaveShortcut = useCallback(async (accelerator) => {
    if (!window.assistantAPI) {
      return { ok: false, error: 'Desktop bridge unavailable.' };
    }
    const result = await window.assistantAPI.setShortcut(accelerator);
    const refreshed = await window.assistantAPI.getState();
    setAppState(refreshed);
    return result;
  }, []);

  const handleResetShortcut = useCallback(async () => {
    if (!window.assistantAPI) {
      return { ok: false, error: 'Desktop bridge unavailable.' };
    }
    const result = await window.assistantAPI.resetShortcut();
    const refreshed = await window.assistantAPI.getState();
    setAppState(refreshed);
    return result;
  }, []);

  const handleSaveSelectedTextShortcut = useCallback(
    async (accelerator) => {
      if (!window.assistantAPI) {
        return { ok: false, error: 'Desktop bridge unavailable.' };
      }
      if (!isValidKeyboardAccelerator(accelerator)) {
        return { ok: false, error: 'Invalid Selected Text shortcut.' };
      }
      if (
        acceleratorsMatch(accelerator, appState.shortcut?.accelerator) ||
        acceleratorsMatch(accelerator, pushToTalkShortcut)
      ) {
        return {
          ok: false,
          error: 'Selected Text, orb toggle, and push-to-talk shortcuts must be different.',
        };
      }
      const result = await window.assistantAPI.setSelectedTextShortcut(accelerator);
      const refreshed = await window.assistantAPI.getState();
      setAppState(refreshed);
      return result;
    },
    [appState.shortcut?.accelerator, pushToTalkShortcut]
  );

  const handleResetSelectedTextShortcut = useCallback(async () => {
    if (!window.assistantAPI) {
      return { ok: false, error: 'Desktop bridge unavailable.' };
    }
    if (acceleratorsMatch(DEFAULT_SELECTED_TEXT_SHORTCUT, pushToTalkShortcut)) {
      return {
        ok: false,
        error: 'Selected Text and push-to-talk shortcuts must be different.',
      };
    }
    const result = await window.assistantAPI.resetSelectedTextShortcut();
    const refreshed = await window.assistantAPI.getState();
    setAppState(refreshed);
    return result;
  }, [pushToTalkShortcut]);

  const handleResetPosition = useCallback(() => {
    window.assistantAPI?.resetPosition();
  }, []);

  const handlePushToTalkShortcutChange = useCallback(
    (nextShortcut) => {
      if (
        typeof nextShortcut !== 'string' ||
        (nextShortcut && !isValidKeyboardAccelerator(nextShortcut))
      ) {
        return { ok: false, error: 'Invalid push-to-talk shortcut.' };
      }
      if (
        acceleratorsMatch(nextShortcut, appState.shortcut?.accelerator) ||
        acceleratorsMatch(nextShortcut, appState.selectedTextShortcut?.accelerator)
      ) {
        return {
          ok: false,
          error: 'The orb toggle, Selected Text, and push-to-talk shortcuts must be different.',
        };
      }
      try {
        window.localStorage.setItem('aether.pushToTalkShortcut', nextShortcut);
      } catch {
        return { ok: false, error: 'Could not save the shortcut locally.' };
      }
      setPushToTalkShortcut(nextShortcut);
      return { ok: true, shortcut: nextShortcut };
    },
    [appState.shortcut?.accelerator, appState.selectedTextShortcut?.accelerator]
  );

  const lastMsg = chat.messages[chat.messages.length - 1];
  const orbState = getOrbState({
    isGenerating: chat.isGenerating,
    isListening: composerFocused && activeTab === 'chat',
    isRecording: voice.status === 'recording',
    isTranscribing: transcription.status === 'transcribing',
    lastMessage: lastMsg,
  });
  const orbMotionActive = appState.inOrbWindow || appState.isCollapsing;

  if (appState.inOrbWindow) {
    return (
      <main className="w-full h-full flex items-center justify-center bg-transparent">
        <FloatingOrb
          onExpand={handleExpand}
          onDropFiles={handleOrbDropFiles}
          orbState={orbState}
          motionActive={orbMotionActive}
          shortcutLabel={appState.shortcut?.accelerator?.replace(/CommandOrControl/g, 'Ctrl')}
          shortcutRegistered={Boolean(appState.shortcut?.registered)}
        />
      </main>
    );
  }

  const orbOffset = appState.orbOffset || { x: 328, y: 488 };
  const originX = orbOffset.x + 44;
  const originY = orbOffset.y + 44;
  const isOpen = appState.expanded && !appState.isCollapsing;

  return (
    <main className="w-full h-full relative bg-transparent p-3">
      {/* Underlying orb marker visible smoothly as panel collapses */}
      <div
        className={`absolute pointer-events-none transition-opacity duration-200 ${
          isOpen ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          left: `${orbOffset.x}px`,
          top: `${orbOffset.y}px`,
        }}
      >
        <FloatingOrb
          orbState={orbState}
          motionActive={orbMotionActive}
          shortcutLabel={appState.shortcut?.accelerator?.replace(/CommandOrControl/g, 'Ctrl')}
          shortcutRegistered={Boolean(appState.shortcut?.registered)}
        />
      </div>

      {/* Expanding / collapsing panel */}
      <div
        className={`transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-[0.22] pointer-events-none'
        }`}
        style={{
          transformOrigin: `${originX - 12}px ${originY - 12}px`,
        }}
      >
        <AssistantPanel
          appState={appState}
          chat={chat}
          productivity={productivity}
          desktop={desktop}
          music={music}
          memory={memory}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onComposerFocusChange={setComposerFocused}
          voiceRecorder={voice}
          transcription={transcription}
          pushToTalkShortcut={pushToTalkShortcut}
          onPushToTalkShortcutChange={handlePushToTalkShortcutChange}
          selectedTextRequest={selectedTextRequest}
          onCloseSelectedText={() => {
            setSelectedTextRequest(null);
          }}
          onSaveSelectedTextShortcut={handleSaveSelectedTextShortcut}
          onResetSelectedTextShortcut={handleResetSelectedTextShortcut}
          onCollapse={handleCollapse}
          onSaveShortcut={handleSaveShortcut}
          onResetShortcut={handleResetShortcut}
          onResetPosition={handleResetPosition}
        />
      </div>
    </main>
  );
}
