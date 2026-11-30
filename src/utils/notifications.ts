import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import firebaseConfig from '../../firebase-applet-config.json';
import { formatMessageNotificationPreview } from '../shared/chatLogic';
import { Message } from '../shared/types';

const NOTIF_ENABLED_KEY = 'altili_notif_enabled_v1';
const NOTIF_LAST_SEEN_KEY = 'altili_notif_last_seen_v1';

interface AltiliNotificationsPlugin {
  getStatus(): Promise<{
    supported: boolean;
    permissionGranted: boolean;
    enabled: boolean;
    batteryOptimizationIgnored: boolean;
  }>;
  requestPermission(): Promise<{ granted: boolean }>;
  requestBatteryOptimizationExemption(): Promise<{ ignored: boolean }>;
  syncSession(options: {
    enabled: boolean;
    projectId: string;
    databaseId: string;
    apiKey: string;
    roomCode: string;
    roomName: string;
    memberId: string;
    memberName: string;
    lastSeenIso: string;
  }): Promise<{
    ok: boolean;
    permissionGranted: boolean;
    enabled: boolean;
    batteryOptimizationIgnored: boolean;
  }>;
  markAppForeground(options: {
    foreground: boolean;
    activeChannelId: string;
    lastSeenIso: string;
  }): Promise<void>;
  getPendingOpenRoute(): Promise<{ roomCode: string; channelId: string }>;
  addListener(
    eventName: 'notificationOpen',
    listenerFunc: (data: { roomCode: string; channelId: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const AltiliNotifications = registerPlugin<AltiliNotificationsPlugin>('AltiliNotifications');

export type AppNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AppNotificationState {
  supported: boolean;
  nativeAndroid: boolean;
  permission: AppNotificationPermission;
  enabled: boolean;
  batteryOptimizationIgnored: boolean;
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let sharedAudioCtx: AudioContext | null = null;

export function isNativeAndroidPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function readStoredNotificationsEnabled(): boolean {
  try {
    return localStorage.getItem(NOTIF_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(NOTIF_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function readLastSeenIso(): string {
  try {
    return localStorage.getItem(NOTIF_LAST_SEEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeLastSeenIso(iso: string): void {
  if (!iso) return;
  try {
    const prev = localStorage.getItem(NOTIF_LAST_SEEN_KEY) ?? '';
    const prevMs = Date.parse(prev);
    const nextMs = Date.parse(iso);
    if (Number.isNaN(nextMs)) return;
    if (!prev || Number.isNaN(prevMs) || nextMs > prevMs) {
      localStorage.setItem(NOTIF_LAST_SEEN_KEY, iso);
    }
  } catch {
    // ignore
  }
}

export async function registerWebServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNativeAndroidPlatform()) return null;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export async function getAppNotificationState(): Promise<AppNotificationState> {
  const storedEnabled = readStoredNotificationsEnabled();

  if (isNativeAndroidPlatform()) {
    try {
      const status = await AltiliNotifications.getStatus();
      return {
        supported: true,
        nativeAndroid: true,
        permission: status.permissionGranted ? 'granted' : 'default',
        enabled: storedEnabled && status.permissionGranted,
        batteryOptimizationIgnored: status.batteryOptimizationIgnored,
      };
    } catch {
      return {
        supported: false,
        nativeAndroid: true,
        permission: 'unsupported',
        enabled: false,
        batteryOptimizationIgnored: true,
      };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      supported: false,
      nativeAndroid: false,
      permission: 'unsupported',
      enabled: false,
      batteryOptimizationIgnored: true,
    };
  }

  const perm = Notification.permission as AppNotificationPermission;
  return {
    supported: true,
    nativeAndroid: false,
    permission: perm,
    enabled: storedEnabled && perm === 'granted',
    batteryOptimizationIgnored: true,
  };
}

export async function enableAppNotifications(sessionParams: {
  roomCode: string;
  roomName: string;
  memberId: string;
  memberName: string;
  lastSeenIso?: string;
}): Promise<AppNotificationState> {
  const lastSeenIso = sessionParams.lastSeenIso || readLastSeenIso() || new Date().toISOString();
  writeLastSeenIso(lastSeenIso);

  if (isNativeAndroidPlatform()) {
    const permRes = await AltiliNotifications.requestPermission();
    if (!permRes.granted) {
      writeStoredNotificationsEnabled(false);
      return getAppNotificationState();
    }
    writeStoredNotificationsEnabled(true);
    await syncAppNotificationSession({
      ...sessionParams,
      lastSeenIso,
      enabled: true,
    });
    return getAppNotificationState();
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    writeStoredNotificationsEnabled(false);
    return getAppNotificationState();
  }

  void registerWebServiceWorker();
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission === 'granted') {
    writeStoredNotificationsEnabled(true);
  } else {
    writeStoredNotificationsEnabled(false);
  }
  return getAppNotificationState();
}

export async function disableAppNotifications(): Promise<AppNotificationState> {
  writeStoredNotificationsEnabled(false);
  if (isNativeAndroidPlatform()) {
    try {
      await AltiliNotifications.syncSession({
        enabled: false,
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
        apiKey: firebaseConfig.apiKey,
        roomCode: '',
        roomName: '',
        memberId: '',
        memberName: '',
        lastSeenIso: '',
      });
    } catch {
      // ignore
    }
  }
  return getAppNotificationState();
}

export async function syncAppNotificationSession(params: {
  roomCode: string;
  roomName: string;
  memberId: string;
  memberName: string;
  lastSeenIso?: string;
  enabled?: boolean;
}): Promise<void> {
  if (!isNativeAndroidPlatform()) return;
  const enabled = params.enabled ?? readStoredNotificationsEnabled();
  const lastSeenIso = params.lastSeenIso || readLastSeenIso() || new Date().toISOString();
  try {
    await AltiliNotifications.syncSession({
      enabled,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      apiKey: firebaseConfig.apiKey,
      roomCode: params.roomCode,
      roomName: params.roomName || 'Altılı',
      memberId: params.memberId,
      memberName: params.memberName,
      lastSeenIso,
    });
  } catch {
    // ignore if plugin unavailable
  }
}

export async function syncAppForegroundState(params: {
  foreground: boolean;
  activeChannelId: string;
  lastSeenIso?: string;
}): Promise<void> {
  if (params.lastSeenIso) {
    writeLastSeenIso(params.lastSeenIso);
  }
  if (!isNativeAndroidPlatform()) return;
  try {
    await AltiliNotifications.markAppForeground({
      foreground: params.foreground,
      activeChannelId: params.activeChannelId,
      lastSeenIso: params.lastSeenIso || '',
    });
  } catch {
    // ignore
  }
}

export async function requestAndroidBatteryExemption(): Promise<boolean> {
  if (!isNativeAndroidPlatform()) return true;
  try {
    const res = await AltiliNotifications.requestBatteryOptimizationExemption();
    return res.ignored;
  } catch {
    return false;
  }
}

export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  } catch {
    // ignore autoplay restriction
  }
}

export async function showWebIncomingNotification(params: {
  message: Message;
  roomCode: string;
  channelName?: string;
}): Promise<void> {
  if (isNativeAndroidPlatform()) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted' || !readStoredNotificationsEnabled()) return;

  const { title, body } = formatMessageNotificationPreview(params.message, params.channelName);
  playNotificationChime();

  const reg = await registerWebServiceWorker();
  if (reg && reg.active) {
    reg.active.postMessage({
      type: 'SHOW_NOTIFICATION',
      title,
      body,
      tag: `altili-${params.message.channelId}`,
      roomCode: params.roomCode,
      channelId: params.message.channelId,
    });
    return;
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: `altili-${params.message.channelId}`,
    });
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('altili:open-channel', {
          detail: {
            roomCode: params.roomCode,
            channelId: params.message.channelId,
          },
        }),
      );
      n.close();
    };
  } catch {
    // ignore if browser requires SW context (e.g. Android Chrome)
    if (reg) {
      await reg
        .showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `altili-${params.message.channelId}`,
          data: {
            roomCode: params.roomCode,
            channelId: params.message.channelId,
          },
        })
        .catch(() => {});
    }
  }
}

export function subscribeNotificationNavigation(
  onNavigate: (target: { roomCode: string; channelId: string }) => void,
): () => void {
  const cleanups: Array<() => void> = [];

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ roomCode?: string; channelId?: string }>).detail;
    if (detail?.channelId) {
      onNavigate({
        roomCode: detail.roomCode ?? '',
        channelId: detail.channelId,
      });
    }
  };
  window.addEventListener('altili:open-channel', handleCustomEvent);
  cleanups.push(() => window.removeEventListener('altili:open-channel', handleCustomEvent));

  if (!isNativeAndroidPlatform() && 'serviceWorker' in navigator) {
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'ALTILI_OPEN_CHANNEL' && data.channelId) {
        onNavigate({
          roomCode: String(data.roomCode ?? ''),
          channelId: String(data.channelId),
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    cleanups.push(() => navigator.serviceWorker.removeEventListener('message', handleSwMessage));
  }

  if (isNativeAndroidPlatform()) {
    let listenerHandle: PluginListenerHandle | null = null;
    void AltiliNotifications.addListener('notificationOpen', (data) => {
      if (data?.channelId) {
        onNavigate({
          roomCode: data.roomCode ?? '',
          channelId: data.channelId,
        });
      }
    }).then((h) => {
      listenerHandle = h;
    });

    void AltiliNotifications.getPendingOpenRoute().then((pending) => {
      if (pending?.channelId) {
        onNavigate({
          roomCode: pending.roomCode ?? '',
          channelId: pending.channelId,
        });
      }
    });

    cleanups.push(() => {
      if (listenerHandle) {
        void listenerHandle.remove();
      }
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
