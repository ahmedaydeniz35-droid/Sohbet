import { useCallback, useEffect, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { OnboardingView } from './components/OnboardingView';
import { useChatSocket } from './hooks/useChatSocket';
import { normalizeRoomCode } from './shared/chatLogic';
import { ClientSession } from './shared/types';
import { buildApiUrl } from './utils/serverConfig';

const TAB_SESSION_KEY = 'altili_tab_session_v1';
const SAVED_SESSION_KEY = 'altili_last_session_v1';
const THEME_KEY = 'altili_theme_v1';

function readStoredSession(storage: Storage, key: string): ClientSession | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientSession;
    if (parsed?.roomCode && parsed?.memberId && parsed?.memberName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [session, setSession] = useState<ClientSession | null>(() =>
    readStoredSession(sessionStorage, TAB_SESSION_KEY),
  );
  const [savedSession, setSavedSession] = useState<ClientSession | null>(() =>
    readStoredSession(localStorage, SAVED_SESSION_KEY),
  );
  const [entryError, setEntryError] = useState<string | null>(null);
  const [autostartPending, setAutostartPending] = useState(false);

  const params = new URLSearchParams(window.location.search);
  const queryRoom = normalizeRoomCode(params.get('room') ?? '');
  const autostart = params.get('autostart') === '1';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [darkMode]);

  const handleSessionReady = useCallback((nextSession: ClientSession) => {
    setSession(nextSession);
    setSavedSession(nextSession);
    setEntryError(null);
    try {
      sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(nextSession));
      localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(nextSession));
    } catch {
      // ignore
    }
  }, []);

  const handleInvalidSession = useCallback((reason: string) => {
    setSession(null);
    setEntryError(reason);
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Support ?autostart=1 to jump directly into the demo room for instant access
  useEffect(() => {
    if (!autostart || session || autostartPending) return;
    setAutostartPending(true);
    const targetCode = queryRoom || 'HALKA6';
    const guestName = `Konuk ${Math.floor(10 + Math.random() * 89)}`;
    fetch(buildApiUrl(`/api/rooms/${targetCode}/join`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: guestName }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Odaya otomatik giriş yapılamadı.');
        }
        handleSessionReady({
          roomCode: data.roomCode,
          memberId: data.member.id,
          memberName: data.member.name,
          color: data.member.color,
        });
      })
      .catch((err: Error) => {
        setEntryError(err.message);
      })
      .finally(() => {
        setAutostartPending(false);
      });
  }, [autostart, session, autostartPending, queryRoom, handleSessionReady]);

  const {
    room,
    typingByChannel,
    connectionState,
    socketError,
    clearSocketError,
    sendMessage,
    editMessage,
    deleteMessage,
    reactMessage,
    pinMessage,
    votePoll,
    setTyping,
    createChannel,
    openDm,
    lastOpenedChannelId,
  } = useChatSocket(session, handleInvalidSession);

  async function handleLeaveRoom() {
    if (!session) return;
    const current = session;
    setSession(null);
    setSavedSession(null);
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
      localStorage.removeItem(SAVED_SESSION_KEY);
    } catch {
      // ignore
    }
    try {
      await fetch(buildApiUrl(`/api/rooms/${current.roomCode}/leave`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: current.memberId }),
      });
    } catch {
      // ignore network error on leave
    }
  }

  if (!session) {
    return (
      <OnboardingView
        initialRoomCode={queryRoom || 'HALKA6'}
        initialError={entryError}
        savedSession={savedSession}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onSessionReady={handleSessionReady}
      />
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center px-6">
        <div className="text-center space-y-2">
          <p className="font-display text-base font-semibold">Odaya bağlanılıyor...</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {session.roomCode} odası yükleniyor.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ChatWorkspace
      room={room}
      session={session}
      typingByChannel={typingByChannel}
      connectionState={connectionState}
      socketError={socketError}
      lastOpenedChannelId={lastOpenedChannelId}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
      onClearSocketError={clearSocketError}
      onSendMessage={sendMessage}
      onEditMessage={editMessage}
      onDeleteMessage={deleteMessage}
      onReactMessage={reactMessage}
      onPinMessage={pinMessage}
      onVotePoll={votePoll}
      onSetTyping={setTyping}
      onCreateChannel={createChannel}
      onOpenDm={openDm}
      onLeaveRoom={handleLeaveRoom}
    />
  );
}
