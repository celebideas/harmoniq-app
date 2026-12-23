package com.listenhub.app;

import android.content.ComponentName;
import android.content.Context;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.service.notification.NotificationListenerService;

import java.util.List;

/**
 * Universal media session observer for Spotify, YouTube Music, Apple Music, Deezer, etc.
 * Feeds live track title, artist, album, duration, position, and play state directly into
 * ListenHub's WebView bridge (`window.ListenHubNative.onPlaybackUpdate`).
 */
public class ListenHubMediaListenerService extends NotificationListenerService {

    public interface Listener {
        void onPlaybackChanged(
            String title,
            String artist,
            String album,
            long durationSec,
            long positionSec,
            boolean isPlaying
        );
    }

    private static volatile Listener sListener;
    private static volatile MediaController sActiveController;
    private static volatile String sLastSignature = "";

    private MediaSessionManager sessionManager;
    private MediaSessionManager.OnActiveSessionsChangedListener sessionsListener;

    private final MediaController.Callback controllerCallback = new MediaController.Callback() {
        @Override
        public void onMetadataChanged(MediaMetadata metadata) {
            emitCurrentControllerState();
        }

        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            emitCurrentControllerState();
        }
    };

    public static void setListener(Listener listener) {
        sListener = listener;
        emitCurrentControllerState();
    }

    public static void dispatchControl(String action, double timeSec) {
        MediaController controller = sActiveController;
        if (controller == null) return;
        try {
            MediaController.TransportControls controls = controller.getTransportControls();
            if ("play".equals(action)) {
                controls.play();
            } else if ("pause".equals(action)) {
                controls.pause();
            } else if ("seek".equals(action)) {
                controls.seekTo(Math.max(0L, Math.round(timeSec * 1000.0)));
            }
        } catch (Throwable ignored) {
            // Controller may have been revoked or backgrounded
        }
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        startObservingSessions();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        try {
            if (sessionManager != null && sessionsListener != null) {
                sessionManager.removeOnActiveSessionsChangedListener(sessionsListener);
            }
            if (sActiveController != null) {
                sActiveController.unregisterCallback(controllerCallback);
            }
        } catch (Throwable ignored) {
        }
        sActiveController = null;
    }

    private void startObservingSessions() {
        try {
            sessionManager = (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (sessionManager == null) return;
            ComponentName component = new ComponentName(this, ListenHubMediaListenerService.class);
            sessionsListener = this::pickBestController;
            sessionManager.addOnActiveSessionsChangedListener(sessionsListener, component);
            pickBestController(sessionManager.getActiveSessions(component));
        } catch (SecurityException ignored) {
            // Notification access not yet granted by user
        } catch (Throwable ignored) {
        }
    }

    private void pickBestController(List<MediaController> controllers) {
        if (controllers == null || controllers.isEmpty()) {
            detachController();
            return;
        }
        MediaController chosen = null;
        for (MediaController c : controllers) {
            if (c == null) continue;
            if (getPackageName().equals(c.getPackageName())) continue;
            PlaybackState st = c.getPlaybackState();
            if (st != null && st.getState() == PlaybackState.STATE_PLAYING) {
                chosen = c;
                break;
            }
            if (chosen == null && c.getMetadata() != null) {
                chosen = c;
            }
        }
        if (chosen == null) {
            detachController();
            return;
        }
        if (sActiveController != chosen) {
            detachController();
            sActiveController = chosen;
            try {
                sActiveController.registerCallback(controllerCallback);
            } catch (Throwable ignored) {
            }
        }
        emitCurrentControllerState();
    }

    private void detachController() {
        if (sActiveController != null) {
            try {
                sActiveController.unregisterCallback(controllerCallback);
            } catch (Throwable ignored) {
            }
            sActiveController = null;
        }
    }

    private static void emitCurrentControllerState() {
        Listener listener = sListener;
        MediaController controller = sActiveController;
        if (listener == null || controller == null) return;
        try {
            MediaMetadata metadata = controller.getMetadata();
            if (metadata == null) return;
            String title = metadata.getString(MediaMetadata.METADATA_KEY_TITLE);
            String artist = metadata.getString(MediaMetadata.METADATA_KEY_ARTIST);
            if (artist == null || artist.trim().isEmpty()) {
                artist = metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
            }
            if (title == null || title.trim().isEmpty()) return;
            if (artist == null) artist = "";
            String album = metadata.getString(MediaMetadata.METADATA_KEY_ALBUM);
            if (album == null) album = "";
            long durationMs = Math.max(0L, metadata.getLong(MediaMetadata.METADATA_KEY_DURATION));
            PlaybackState state = controller.getPlaybackState();
            boolean isPlaying = state != null && state.getState() == PlaybackState.STATE_PLAYING;
            long posMs = state != null ? Math.max(0L, state.getPosition()) : 0L;

            long durationSec = durationMs / 1000L;
            long positionSec = posMs / 1000L;
            String sig = title + "|" + artist + "|" + isPlaying + "|" + positionSec;
            if (sig.equals(sLastSignature)) return;
            sLastSignature = sig;

            listener.onPlaybackChanged(title, artist, album, durationSec, positionSec, isPlaying);
        } catch (Throwable ignored) {
        }
    }
}
