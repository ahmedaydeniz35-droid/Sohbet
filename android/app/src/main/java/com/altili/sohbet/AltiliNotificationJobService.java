package com.altili.sohbet;

import android.app.job.JobParameters;
import android.app.job.JobService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class AltiliNotificationJobService extends JobService {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public boolean onStartJob(JobParameters params) {
        executor.execute(() -> {
            try {
                if (
                    AltiliNotificationPrefs.isEnabled(getApplicationContext())
                    && AltiliNotificationFetcher.hasNotificationPermission(getApplicationContext())
                ) {
                    AltiliNotificationFetcher.pollAndNotify(getApplicationContext());
                    AltiliNotificationService.startOrStop(getApplicationContext());
                }
            } finally {
                jobFinished(params, false);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    @Override
    public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }
}
