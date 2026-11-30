package com.altili.sohbet;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

final class AltiliNotificationFetcher {
    static final String CHANNEL_MESSAGES = "altili_messages";
    static final String CHANNEL_STATUS = "altili_bg_status";
    static final int STATUS_NOTIFICATION_ID = 4100;
    static final String EXTRA_ROOM_CODE = "altili_room_code";
    static final String EXTRA_CHANNEL_ID = "altili_channel_id";

    private AltiliNotificationFetcher() {}

    static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        if (nm.getNotificationChannel(CHANNEL_MESSAGES) == null) {
            NotificationChannel msgChannel = new NotificationChannel(
                CHANNEL_MESSAGES,
                "Yeni Mesajlar",
                NotificationManager.IMPORTANCE_HIGH
            );
            msgChannel.setDescription("Uygulama kapalıyken gelen mesaj ve dosya bildirimleri");
            msgChannel.enableVibration(true);
            msgChannel.setShowBadge(true);
            msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            if (soundUri != null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                msgChannel.setSound(soundUri, attrs);
            }
            nm.createNotificationChannel(msgChannel);
        }

        if (nm.getNotificationChannel(CHANNEL_STATUS) == null) {
            NotificationChannel statusChannel = new NotificationChannel(
                CHANNEL_STATUS,
                "Arka Plan Bağlantısı",
                NotificationManager.IMPORTANCE_MIN
            );
            statusChannel.setDescription("Uygulama kapalıyken anlık mesaj kontrolünü açık tutar");
            statusChannel.setShowBadge(false);
            statusChannel.enableVibration(false);
            statusChannel.setSound(null, null);
            nm.createNotificationChannel(statusChannel);
        }
    }

    static Notification buildForegroundStatusNotification(Context context) {
        ensureChannels(context);
        String roomName = AltiliNotificationPrefs.getRoomName(context);
        String roomCode = AltiliNotificationPrefs.getRoomCode(context);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (!roomCode.isEmpty()) {
            openIntent.putExtra(EXTRA_ROOM_CODE, roomCode);
        }

        PendingIntent pi = PendingIntent.getActivity(
            context,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String subtitle = roomCode.isEmpty()
            ? "Anlık bildirimler aktif"
            : roomName + " (" + roomCode + ") · Bildirimler açık";

        return new NotificationCompat.Builder(context, CHANNEL_STATUS)
            .setSmallIcon(R.drawable.ic_stat_altili)
            .setContentTitle("Altılı")
            .setContentText(subtitle)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setContentIntent(pi)
            .build();
    }

    static boolean pollAndNotify(Context context) {
        if (!AltiliNotificationPrefs.isEnabled(context)) {
            return true;
        }
        if (!hasNotificationPermission(context)) {
            return true;
        }

        String projectId = AltiliNotificationPrefs.getProjectId(context);
        String databaseId = AltiliNotificationPrefs.getDatabaseId(context);
        String apiKey = AltiliNotificationPrefs.getApiKey(context);
        String roomCode = AltiliNotificationPrefs.getRoomCode(context);
        String roomName = AltiliNotificationPrefs.getRoomName(context);
        String selfMemberId = AltiliNotificationPrefs.getMemberId(context);

        HttpURLConnection conn = null;
        try {
            String endpoint = String.format(
                Locale.US,
                "https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/rooms/%s:runQuery?key=%s",
                URLEncoder.encode(projectId, "UTF-8"),
                URLEncoder.encode(databaseId, "UTF-8"),
                URLEncoder.encode(roomCode, "UTF-8"),
                URLEncoder.encode(apiKey, "UTF-8")
            );

            JSONObject queryBody = new JSONObject();
            JSONObject structured = new JSONObject();
            JSONArray fromArr = new JSONArray();
            fromArr.put(new JSONObject().put("collectionId", "messages"));
            structured.put("from", fromArr);

            JSONArray orderByArr = new JSONArray();
            JSONObject orderItem = new JSONObject();
            orderItem.put("field", new JSONObject().put("fieldPath", "createdAt"));
            orderItem.put("direction", "DESCENDING");
            orderByArr.put(orderItem);
            structured.put("orderBy", orderByArr);
            structured.put("limit", 12);
            queryBody.put("structuredQuery", structured);

            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            byte[] payloadBytes = queryBody.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payloadBytes);
                os.flush();
            }

            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                return false;
            }

            InputStream is = conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }

            JSONArray rows = new JSONArray(sb.toString());
            List<ParsedMessage> newMessages = new ArrayList<>();
            long lastSeenMs = AltiliNotificationPrefs.getLastSeenMs(context);
            long newestSeenMs = lastSeenMs;

            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null || !row.has("document")) continue;
                JSONObject doc = row.optJSONObject("document");
                if (doc == null) continue;
                JSONObject fields = doc.optJSONObject("fields");
                if (fields == null) continue;

                String id = strField(fields, "id");
                String channelId = strField(fields, "channelId");
                String senderId = strField(fields, "senderId");
                String senderName = strField(fields, "senderName");
                String createdAtIso = tsField(fields, "createdAt");
                long createdMs = AltiliNotificationPrefs.parseIsoTimestampMs(createdAtIso);

                if (createdMs > newestSeenMs) {
                    newestSeenMs = createdMs;
                }
                if (id.isEmpty() || createdMs <= lastSeenMs) {
                    continue;
                }
                if (boolField(fields, "deleted")) {
                    continue;
                }
                if (selfMemberId.equals(senderId)) {
                    continue;
                }
                if (channelId.startsWith("dm_") && !isDmParticipant(channelId, selfMemberId)) {
                    continue;
                }
                if (AltiliNotificationPrefs.hasSeenMessageId(context, id)) {
                    continue;
                }

                boolean foreground = AltiliNotificationPrefs.isAppForeground(context);
                String activeChannel = AltiliNotificationPrefs.getActiveChannelId(context);
                if (foreground && channelId.equals(activeChannel)) {
                    AltiliNotificationPrefs.markSeenMessageId(context, id);
                    continue;
                }

                String previewBody = buildPreviewBody(fields);
                if (previewBody.isEmpty()) continue;

                newMessages.add(new ParsedMessage(id, channelId, senderName, previewBody, createdMs));
            }

            if (!newMessages.isEmpty()) {
                Collections.reverse(newMessages);
                ensureChannels(context);
                for (ParsedMessage msg : newMessages) {
                    showIncomingNotification(context, roomCode, roomName, msg);
                    AltiliNotificationPrefs.markSeenMessageId(context, msg.id);
                }
            }

            if (newestSeenMs > lastSeenMs) {
                AltiliNotificationPrefs.updateLastSeenMs(context, newestSeenMs);
            }
            return true;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static void showIncomingNotification(
        Context context,
        String roomCode,
        String roomName,
        ParsedMessage msg
    ) {
        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        tapIntent.putExtra(EXTRA_ROOM_CODE, roomCode);
        tapIntent.putExtra(EXTRA_CHANNEL_ID, msg.channelId);

        int reqCode = (roomCode + ":" + msg.channelId).hashCode();
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String channelLabel = msg.channelId.startsWith("dm_")
            ? "Özel Mesaj"
            : "#" + msg.channelId;
        String title = msg.senderName + " · " + channelLabel;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_stat_altili)
            .setContentTitle(title)
            .setContentText(msg.body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(msg.body))
            .setSubText(roomName)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setWhen(msg.createdMs > 0L ? msg.createdMs : System.currentTimeMillis())
            .setContentIntent(pendingIntent);

        try {
            Bitmap largeIcon = BitmapFactory.decodeResource(context.getResources(), R.mipmap.ic_launcher);
            if (largeIcon != null) {
                builder.setLargeIcon(largeIcon);
            }
        } catch (Exception ignored) {
            // ignore bitmap decode failure
        }

        if (hasNotificationPermission(context)) {
            int notifId = 5000 + Math.abs(msg.channelId.hashCode() % 10000);
            NotificationManagerCompat.from(context).notify(notifId, builder.build());
        }
    }

    private static boolean isDmParticipant(String channelId, String memberId) {
        if (memberId == null || memberId.isEmpty()) return false;
        return channelId.startsWith("dm_" + memberId + "__") || channelId.endsWith("__" + memberId);
    }

    private static String buildPreviewBody(JSONObject fields) {
        String content = strField(fields, "content").trim();
        if (boolField(fields, "hasAudio")) {
            long dur = intField(fields, "audioDuration");
            long mins = Math.max(0L, dur) / 60L;
            long secs = Math.max(0L, dur) % 60L;
            String durText = String.format(Locale.US, "%d:%02d", mins, secs);
            return "Sesli mesaj (" + durText + ")";
        }
        if (boolField(fields, "hasAttachment")) {
            String cat = strField(fields, "attachmentCategory");
            String name = strField(fields, "attachmentName");
            String catLabel = categoryLabel(cat);
            String prefix = name.isEmpty() ? catLabel : catLabel + ": " + name;
            return content.isEmpty() ? prefix : prefix + " — " + content;
        }
        if (boolField(fields, "hasPoll")) {
            String q = strField(fields, "pollQuestion").trim();
            return q.isEmpty() ? "Yeni anket" : "Anket: " + q;
        }
        return content;
    }

    private static String categoryLabel(String category) {
        switch (category) {
            case "image":
                return "Fotoğraf";
            case "video":
                return "Video";
            case "audio":
                return "Ses Dosyası";
            case "pdf":
                return "PDF Belgesi";
            case "apk":
                return "Android APK";
            default:
                return "Dosya";
        }
    }

    private static String strField(JSONObject fields, String key) {
        JSONObject obj = fields.optJSONObject(key);
        return obj == null ? "" : obj.optString("stringValue", "");
    }

    private static boolean boolField(JSONObject fields, String key) {
        JSONObject obj = fields.optJSONObject(key);
        return obj != null && obj.optBoolean("booleanValue", false);
    }

    private static long intField(JSONObject fields, String key) {
        JSONObject obj = fields.optJSONObject(key);
        if (obj == null) return 0L;
        String val = obj.optString("integerValue", "0");
        try {
            return Long.parseLong(val);
        } catch (NumberFormatException e) {
            return 0L;
        }
    }

    private static String tsField(JSONObject fields, String key) {
        JSONObject obj = fields.optJSONObject(key);
        return obj == null ? "" : obj.optString("timestampValue", "");
    }

    private static final class ParsedMessage {
        final String id;
        final String channelId;
        final String senderName;
        final String body;
        final long createdMs;

        ParsedMessage(String id, String channelId, String senderName, String body, long createdMs) {
            this.id = id;
            this.channelId = channelId;
            this.senderName = senderName.isEmpty() ? "Üye" : senderName;
            this.body = body;
            this.createdMs = createdMs;
        }
    }
}
