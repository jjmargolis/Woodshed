package io.github.jjmargolis.woodshed

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Bundle
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.media.app.NotificationCompat.MediaStyle

/**
 * Keeps the app's process alive and the CPU awake while the WebView plays with the screen off.
 *
 * The audio itself is rendered by the page (Web Audio and the stretch worklet). This service
 * contributes what Android asks of a background player: a foreground service of type
 * mediaPlayback, a MediaSession that puts play/pause and loop on/off on the lock screen and
 * play/pause on headset buttons, a partial wake lock held while playing, and audio focus, so
 * that a phone call or unplugged headphones pause the music.
 */
class PlaybackService : Service() {
    data class State(val title: String, val loop: String, val playing: Boolean)

    private lateinit var session: MediaSessionCompat
    private lateinit var wakeLock: PowerManager.WakeLock
    private lateinit var notifications: NotificationManager
    private lateinit var audio: AudioManager
    private var playing = false

    /** True while a call or another app has borrowed the audio and we paused for it. */
    private var resumeOnFocusGain = false

    private val focusRequest: AudioFocusRequest by lazy {
        AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build(),
            )
            .setOnAudioFocusChangeListener { change -> onFocusChange(change) }
            .build()
    }

    /** Headphones unplugged or a Bluetooth headset gone: do not carry on through the speaker. */
    private val becomingNoisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (playing) onAction?.invoke("pause")
        }
    }

    override fun onCreate() {
        super.onCreate()
        notifications = getSystemService(NotificationManager::class.java)
        audio = getSystemService(AudioManager::class.java)
        ContextCompat.registerReceiver(
            this, becomingNoisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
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

                override fun onCustomAction(action: String?, extras: Bundle?) {
                    if (action == ACTION_TOGGLE_LOOP) onAction?.invoke("toggleLoop")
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
        playing = state.playing
        if (state.playing) {
            wakeLock.acquire()
            resumeOnFocusGain = false
            audio.requestAudioFocus(focusRequest)
        } else {
            wakeLock.release()
            // A pause we made for a phone call keeps its place in line, to hear when the call ends.
            if (!resumeOnFocusGain) audio.abandonAudioFocusRequest(focusRequest)
        }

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
                .addCustomAction(
                    PlaybackStateCompat.CustomAction.Builder(ACTION_TOGGLE_LOOP, "Loop", R.drawable.ic_action_loop)
                        .build(),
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

    private fun onFocusChange(change: Int) {
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS -> {
                resumeOnFocusGain = false
                if (playing) onAction?.invoke("pause")
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> if (playing) {
                resumeOnFocusGain = true
                onAction?.invoke("pause")
            }
            AudioManager.AUDIOFOCUS_GAIN -> if (resumeOnFocusGain) {
                resumeOnFocusGain = false
                wakeLock.acquire(RESUME_GRACE_MS)
                onAction?.invoke("play")
            }
            // AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK: Android lowers the volume itself.
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) = stopSelf()

    override fun onDestroy() {
        instance = null
        unregisterReceiver(becomingNoisy)
        audio.abandonAudioFocusRequest(focusRequest)
        session.release()
        wakeLock.release()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL = "playback"
        private const val NOTIFICATION_ID = 1
        private const val RESUME_GRACE_MS = 10_000L
        private const val ACTION_TOGGLE_LOOP = "toggleLoop"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_LOOP = "loop"
        private const val EXTRA_PLAYING = "playing"

        /** The running service, or null. Read and written on the main thread only. */
        var instance: PlaybackService? = null
            private set

        /**
         * Receives "play", "pause" or "toggleLoop" when the lock screen, the shade, a headset or
         * Android itself (audio focus, headphones unplugged) asks for it.
         */
        var onAction: ((String) -> Unit)? = null

        fun intent(context: Context, state: State): Intent =
            Intent(context, PlaybackService::class.java)
                .putExtra(EXTRA_TITLE, state.title)
                .putExtra(EXTRA_LOOP, state.loop)
                .putExtra(EXTRA_PLAYING, state.playing)
    }
}
