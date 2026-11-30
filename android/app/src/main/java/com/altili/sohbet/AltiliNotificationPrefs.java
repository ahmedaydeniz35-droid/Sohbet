package com.altili.sohbet;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

final class AltiliNotificationPrefs {
    private static final String PREFS_NAME = "altili_notif_prefs";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_PROJECT_ID = "project_id";
    private static final String KEY_DATABASE_ID = "database_id";
    private static final String KEY_API_KEY = "api_key";
    private static final String KEY_ROOM_CODE = "room_code";
    private static final String KEY_ROOM_NAME = "room_name";
    private static final String KEY_MEMBER_ID = "member_id";
    private static final String KEY_MEMBER_NAME = "member_name";
    private static final String KEY_LAST_SEEN_MS = "last_seen_ms";
    private static final String KEY_APP_FOREGROUND = "app_foreground";
    private static final String KEY_ACTIVE_CHANNEL = "active_channel";
    private static final String KEY_SEEN_IDS = "seen_ids";
    private static final int MAX_SEEN_IDS = 60;

    private AltiliNotificationPrefs() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    static synchronized void saveSession(
        Context context,
        boolean enabled,
        String projectId,
        String databaseId,
        String apiKey,
        String roomCode,
        String roomName,
        String memberId,
        String memberName,
        String lastSeenIso
    ) {
        SharedPreferences p = prefs(context);
        String prevRoom = p.getString(KEY_ROOM_CODE, "");
        long prevLastSeen = p.getLong(KEY_LAST_SEEN_MS, 0L);
        long incomingMs = parseIsoTimestampMs(lastSeenIso);

        long nextLastSeen = prevLastSeen;
        if (!roomCode.equals(prevRoom) || prevLastSeen <= 0L) {
            nextLastSeen = incomingMs > 0L ? incomingMs : System.currentTimeMillis();
        } else if (incomingMs > prevLastSeen) {
            nextLastSeen = incomingMs;
        }

        SharedPreferences.Editor ed = p.edit();
        ed.putBoolean(KEY_ENABLED, enabled);
        ed.putString(KEY_PROJECT_ID, projectId);
        ed.putString(KEY_DATABASE_ID, databaseId);
        ed.putString(KEY_API_KEY, apiKey);
        ed.putString(KEY_ROOM_CODE, roomCode);
        ed.putString(KEY_ROOM_NAME, roomName);
        ed.putString(KEY_MEMBER_ID, memberId);
        ed.putString(KEY_MEMBER_NAME, memberName);
        ed.putLong(KEY_LAST_SEEN_MS, nextLastSeen);
        if (!roomCode.equals(prevRoom)) {
            ed.putString(KEY_SEEN_IDS, "");
        }
        ed.apply();
    }

    static synchronized void setAppForeground(
        Context context,
        boolean foreground,
        String activeChannelId,
        String lastSeenIso
    ) {
        SharedPreferences p = prefs(context);
        SharedPreferences.Editor ed = p.edit();
        ed.putBoolean(KEY_APP_FOREGROUND, foreground);
        ed.putString(KEY_ACTIVE_CHANNEL, activeChannelId == null ? "" : activeChannelId);
        long incomingMs = parseIsoTimestampMs(lastSeenIso);
        long prevMs = p.getLong(KEY_LAST_SEEN_MS, 0L);
        if (incomingMs > prevMs) {
            ed.putLong(KEY_LAST_SEEN_MS, incomingMs);
        }
        ed.apply();
    }

    static synchronized boolean isEnabled(Context context) {
        SharedPreferences p = prefs(context);
        return p.getBoolean(KEY_ENABLED, false)
            && !p.getString(KEY_ROOM_CODE, "").isEmpty()
            && !p.getString(KEY_MEMBER_ID, "").isEmpty()
            && !p.getString(KEY_PROJECT_ID, "").isEmpty()
            && !p.getString(KEY_DATABASE_ID, "").isEmpty()
            && !p.getString(KEY_API_KEY, "").isEmpty();
    }

    static synchronized boolean getEnabledFlag(Context context) {
        return prefs(context).getBoolean(KEY_ENABLED, false);
    }

    static synchronized String getProjectId(Context context) {
        return prefs(context).getString(KEY_PROJECT_ID, "");
    }

    static synchronized String getDatabaseId(Context context) {
        return prefs(context).getString(KEY_DATABASE_ID, "");
    }

    static synchronized String getApiKey(Context context) {
        return prefs(context).getString(KEY_API_KEY, "");
    }

    static synchronized String getRoomCode(Context context) {
        return prefs(context).getString(KEY_ROOM_CODE, "");
    }

    static synchronized String getRoomName(Context context) {
        return prefs(context).getString(KEY_ROOM_NAME, "Altılı");
    }

    static synchronized String getMemberId(Context context) {
        return prefs(context).getString(KEY_MEMBER_ID, "");
    }

    static synchronized long getLastSeenMs(Context context) {
        return prefs(context).getLong(KEY_LAST_SEEN_MS, 0L);
    }

    static synchronized void updateLastSeenMs(Context context, long ms) {
        SharedPreferences p = prefs(context);
        if (ms > p.getLong(KEY_LAST_SEEN_MS, 0L)) {
            p.edit().putLong(KEY_LAST_SEEN_MS, ms).apply();
        }
    }

    static synchronized boolean isAppForeground(Context context) {
        return prefs(context).getBoolean(KEY_APP_FOREGROUND, false);
    }

    static synchronized String getActiveChannelId(Context context) {
        return prefs(context).getString(KEY_ACTIVE_CHANNEL, "");
    }

    static synchronized boolean hasSeenMessageId(Context context, String msgId) {
        if (msgId == null || msgId.isEmpty()) return false;
        String raw = prefs(context).getString(KEY_SEEN_IDS, "");
        if (raw.isEmpty()) return false;
        String[] parts = raw.split(",");
        for (String id : parts) {
            if (id.equals(msgId)) return true;
        }
        return false;
    }

    static synchronized void markSeenMessageId(Context context, String msgId) {
        if (msgId == null || msgId.isEmpty()) return;
        SharedPreferences p = prefs(context);
        String raw = p.getString(KEY_SEEN_IDS, "");
        List<String> list = new ArrayList<>();
        if (!raw.isEmpty()) {
            list.addAll(Arrays.asList(raw.split(",")));
        }
        if (list.contains(msgId)) return;
        list.add(msgId);
        while (list.size() > MAX_SEEN_IDS) {
            list.remove(0);
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(list.get(i));
        }
        p.edit().putString(KEY_SEEN_IDS, sb.toString()).apply();
    }

    static long parseIsoTimestampMs(String iso) {
        if (iso == null || iso.trim().isEmpty()) return 0L;
        String trimmed = iso.trim();
        if (trimmed.endsWith("Z")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        int dotIdx = trimmed.indexOf('.');
        String base = dotIdx >= 0 ? trimmed.substring(0, dotIdx) : trimmed;
        int millis = 0;
        if (dotIdx >= 0) {
            String frac = trimmed.substring(dotIdx + 1).replaceAll("[^0-9]", "");
            if (frac.length() > 3) frac = frac.substring(0, 3);
            while (frac.length() < 3) frac = frac + "0";
            try {
                millis = Integer.parseInt(frac);
            } catch (NumberFormatException ignored) {
                millis = 0;
            }
        }
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        try {
            Date date = sdf.parse(base);
            if (date == null) return 0L;
            return date.getTime() + millis;
        } catch (ParseException e) {
            return 0L;
        }
    }
}
