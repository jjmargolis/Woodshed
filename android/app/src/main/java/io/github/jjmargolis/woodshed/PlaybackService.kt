package io.github.jjmargolis.woodshed

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.media.app.NotificationCompat.MediaStyle

/**
 * Keeps the app's process alive and the CPU awake while the WebView plays with the screen off.
 *
 * The audio itself is rendered by the page (Web Audio and the stretch worklet). This service
 * contributes the three things Android asks of a background player: a foreground service of
 * type mediaPlayback, a MediaSession that puts play/pause on the lock screen and on headset
 * buttons, and a partial wake lock held while playing.
 */
class PlaybackService : Service() {
    data class State(val title: String, val loop: String, val playing: Boolean)

    private lateinit var session: MediaSessionCompat
    private lateinit var wakeLock: PowerManager.WakeLock
    private lateinit var notifications: NotificationManager

    override fun onCreate() {
        super.onCreate()
        notifications = getSystemService(NotificationManager::class.java)
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW),
        )
        // Not reference counted: acquire and release are idempotent, and a later acquire cancels
        // the timeout of an earlier one.
        wakeLock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Woodshed:playback")
            .apply { setReferenceCounted(false) }
        session = MediaSessionCompat(this, "Woodshed").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    // Hold the CPU until the page has started and reported playing = true.
                    wakeLock.acquire(RESUME_GRACE_MS)
                    onAction?.invoke("play")
                }

                override fun onPause() {
                    onAction?.invoke("pause")
                }
            })
            isActive = true
        }
        instance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val state = State(
            title = intent?.getStringExtra(EXTRA_TITLE) ?: "",
            loop = intent?.getStringExtra(EXTRA_LOOP) ?: "",
            playing = intent?.getBooleanExtra(EXTRA_PLAYING, false) ?: false,
        )
        ServiceCompat.startForeground(
            this, NOTIFICATION_ID, show(state), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
        )
        return START_NOT_STICKY // without the page there is nothing to play
    }

    fun update(state: State) = notifications.notify(NOTIFICATION_ID, show(state))

    /** Applies [state] to the session and the wake lock, and returns the notification for it. */
    private fun show(state: State): Notification {
        if (state.playing) wakeLock.acquire() else wakeLock.release()

        session.setMetadata(
            MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, state.title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, state.loop)
                .build(),
        )
        // Android 13+ draws the lock-screen buttons from these actions, not from the notification.
        session.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY or PlaybackStateCompat.ACTION_PAUSE or
                        PlaybackStateCompat.ACTION_PLAY_PAUSE,
                )
                .setState(
                    if (state.playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
                    PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN,
                    1f,
                )
                .build(),
        )

        val openApp = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_woodshed)
            .setContentTitle(state.title)
            .setContentText(state.loop)
            .setContentIntent(openApp)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(state.playing)
            .setOnlyAlertOnce(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setStyle(MediaStyle().setMediaSession(session.sessionToken))
            .build()
    }

    override fun onTaskRemoved(rootIntent: Intent?) = stopSelf()

    override fun onDestroy() {
        instance = null
        session.release()
        wakeLock.release()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL = "playback"
        private const val NOTIFICATION_ID = 1
        private const val RESUME_GRACE_MS = 10_000L
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_LOOP = "loop"
        private const val EXTRA_PLAYING = "playing"

        /** The running service, or null. Read and written on the main thread only. */
        var instance: PlaybackService? = null
            private set

        /** Receives "play" or "pause" when the lock screen, the shade or a headset asks for it. */
        var onAction: ((String) -> Unit)? = null

        fun intent(context: Context, state: State): Intent =
            Intent(context, PlaybackService::class.java)
                .putExtra(EXTRA_TITLE, state.title)
                .putExtra(EXTRA_LOOP, state.loop)
                .putExtra(EXTRA_PLAYING, state.playing)
    }
}
