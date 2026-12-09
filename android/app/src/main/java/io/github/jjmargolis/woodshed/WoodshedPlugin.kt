package io.github.jjmargolis.woodshed

import android.Manifest
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * The native half of the window.woodshed contract (ANDROID.md §2). So far it carries the
 * playback state to [PlaybackService] and the system's play/pause requests back to the page.
 */
@CapacitorPlugin(
    name = "Woodshed",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class WoodshedPlugin : Plugin() {
    private var askedForNotifications = false

    override fun load() {
        PlaybackService.onAction = { action -> notifyListeners("mediaAction", JSObject().put("action", action)) }
    }

    /** mediaSession({ title, loop, playing }): show this state on the lock screen and in the shade. */
    @PluginMethod
    fun mediaSession(call: PluginCall) {
        val mustAsk = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !askedForNotifications && getPermissionState("notifications") != PermissionState.GRANTED
        if (mustAsk) {
            askedForNotifications = true // once per launch; playback goes ahead whatever the answer
            requestPermissionForAlias("notifications", call, "showPlayback")
        } else {
            showPlayback(call)
        }
    }

    @PermissionCallback
    fun showPlayback(call: PluginCall) {
        val state = PlaybackService.State(
            title = call.getString("title") ?: "",
            loop = call.getString("loop") ?: "",
            playing = call.getBoolean("playing", false) == true,
        )
        activity.runOnUiThread {
            // A running service is updated in place. Only the first call starts it, and that call
            // comes from a tap on Play, so the app is in the foreground as Android 12+ requires.
            val running = PlaybackService.instance
            if (running != null) running.update(state)
            else ContextCompat.startForegroundService(context, PlaybackService.intent(context, state))
        }
        call.resolve()
    }

    override fun handleOnDestroy() {
        PlaybackService.onAction = null
        context.stopService(Intent(context, PlaybackService::class.java))
    }
}
