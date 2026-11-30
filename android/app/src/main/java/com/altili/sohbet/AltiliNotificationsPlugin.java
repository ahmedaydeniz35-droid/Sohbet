package com.altili.sohbet;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "AltiliNotifications",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class AltiliNotificationsPlugin extends Plugin {
    private String pendingRoomCode = "";
    private String pendingChannelId = "";

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String roomCode = intent.getStringExtra(AltiliNotificationFetcher.EXTRA_ROOM_CODE);
        String channelId = intent.getStringExtra(AltiliNotificationFetcher.EXTRA_CHANNEL_ID);
        if (roomCode != null && !roomCode.isEmpty()) {
            pendingRoomCode = roomCode;
            pendingChannelId = channelId != null ? channelId : "";
            JSObject data = new JSObject();
            data.put("roomCode", pendingRoomCode);
            data.put("channelId", pendingChannelId);
            notifyListeners("notificationOpen", data, true);
        }
    }

    @PluginMethod
    public void getPendingOpenRoute(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("roomCode", pendingRoomCode);
        ret.put("channelId", pendingChannelId);
        pendingRoomCode = "";
        pendingChannelId = "";
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("permissionGranted", AltiliNotificationFetcher.hasNotificationPermission(ctx));
        ret.put("enabled", AltiliNotificationPrefs.getEnabledFlag(ctx));
        ret.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", AltiliNotificationFetcher.hasNotificationPermission(getContext()));
            call.resolve(ret);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", AltiliNotificationFetcher.hasNotificationPermission(getContext()));
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        boolean granted = AltiliNotificationFetcher.hasNotificationPermission(getContext());
        if (granted) {
            AltiliNotificationService.startOrStop(getContext());
        }
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !isIgnoringBatteryOptimizations(ctx)) {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                if (getActivity() != null) {
                    getActivity().startActivity(intent);
                }
            } catch (Exception ignored) {
                // Ignore on devices without battery optimization settings screen
            }
        }
        JSObject ret = new JSObject();
        ret.put("ignored", isIgnoringBatteryOptimizations(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void syncSession(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String projectId = call.getString("projectId", "");
        String databaseId = call.getString("databaseId", "");
        String apiKey = call.getString("apiKey", "");
        String roomCode = call.getString("roomCode", "");
        String roomName = call.getString("roomName", "Altılı");
        String memberId = call.getString("memberId", "");
        String memberName = call.getString("memberName", "");
        String lastSeenIso = call.getString("lastSeenIso", "");

        Context ctx = getContext();
        AltiliNotificationPrefs.saveSession(
            ctx,
            enabled,
            projectId,
            databaseId,
            apiKey,
            roomCode,
            roomName,
            memberId,
            memberName,
            lastSeenIso
        );
        AltiliNotificationService.startOrStop(ctx);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("permissionGranted", AltiliNotificationFetcher.hasNotificationPermission(ctx));
        ret.put("enabled", AltiliNotificationPrefs.getEnabledFlag(ctx));
        ret.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void markAppForeground(PluginCall call) {
        boolean foreground = Boolean.TRUE.equals(call.getBoolean("foreground", true));
        String activeChannelId = call.getString("activeChannelId", "");
        String lastSeenIso = call.getString("lastSeenIso", "");
        AltiliNotificationPrefs.setAppForeground(
            getContext(),
            foreground,
            activeChannelId,
            lastSeenIso
        );
        call.resolve();
    }

    private static boolean isIgnoringBatteryOptimizations(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm == null) return true;
        return pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }
}
