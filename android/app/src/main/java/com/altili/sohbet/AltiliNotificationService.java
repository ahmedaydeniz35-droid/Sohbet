package com.altili.sohbet;

import android.app.Notification;
import android.app.Service;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

public class AltiliNotificationService extends Service {
    private static final int JOB_ID = 7102;
    private static final long POLL_INTERVAL_SEC = 8L;

    private ScheduledExecutorService executor;
    private ScheduledFuture<?> pollTask;

    static void startOrStop(Context context) {
        if (
            AltiliNotificationPrefs.isEnabled(context)
            && AltiliNotificationFetcher.hasNotificationPermission(context)
        ) {
            scheduleWatchdogJob(context);
            Intent intent = new Intent(context, AltiliNotificationService.class);
            try {
                ContextCompat.startForegroundService(context, intent);
            } catch (Exception ignored) {
                // Fallback to JobScheduler if background start restriction applies
            }
        } else {
            cancelWatchdogJob(context);
            context.stopService(new Intent(context, AltiliNotificationService.class));
        }
    }

    static void scheduleWatchdogJob(Context context) {
        JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler == null) return;
        ComponentName component = new ComponentName(context, AltiliNotificationJobService.class);
        JobInfo.Builder builder = new JobInfo.Builder(JOB_ID, component)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true)
            .setPeriodic(15L * 60L * 1000L);
        try {
            scheduler.schedule(builder.build());
        } catch (Exception ignored) {
            // Ignore if scheduler limit reached
        }
    }

    static void cancelWatchdogJob(Context context) {
        JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler != null) {
            scheduler.cancel(JOB_ID);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        executor = Executors.newSingleThreadScheduledExecutor();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (
            !AltiliNotificationPrefs.isEnabled(this)
            || !AltiliNotificationFetcher.hasNotificationPermission(this)
        ) {
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification statusNotification = AltiliNotificationFetcher.buildForegroundStatusNotification(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                AltiliNotificationFetcher.STATUS_NOTIFICATION_ID,
                statusNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(AltiliNotificationFetcher.STATUS_NOTIFICATION_ID, statusNotification);
        }

        if (pollTask == null || pollTask.isCancelled() || pollTask.isDone()) {
            pollTask = executor.scheduleWithFixedDelay(
                () -> {
                    if (!AltiliNotificationPrefs.isEnabled(getApplicationContext())) {
                        stopSelf();
                        return;
                    }
                    AltiliNotificationFetcher.pollAndNotify(getApplicationContext());
                },
                1L,
                POLL_INTERVAL_SEC,
                TimeUnit.SECONDS
            );
        }

        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        AltiliNotificationPrefs.setAppForeground(this, false, "", "");
        if (AltiliNotificationPrefs.isEnabled(this)) {
            scheduleWatchdogJob(this);
            Intent restart = new Intent(getApplicationContext(), AltiliNotificationService.class);
            try {
                ContextCompat.startForegroundService(getApplicationContext(), restart);
            } catch (Exception ignored) {
                // Watchdog job will keep notifications active
            }
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (pollTask != null) {
            pollTask.cancel(true);
            pollTask = null;
        }
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
