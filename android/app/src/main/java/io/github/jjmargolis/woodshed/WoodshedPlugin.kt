package io.github.jjmargolis.woodshed

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File

/**
 * The native half of the window.woodshed contract (ANDROID.md §2): the music folder
 * ([MusicFolder]), the JSON data files ([JsonFiles]), and playback state to [PlaybackService]
 * with the system's media requests coming back to the page, keep-awake and haptics.
 */
@CapacitorPlugin(
    name = "Woodshed",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class WoodshedPlugin : Plugin() {
    private var askedForNotifications = false
    private lateinit var stores: JsonFiles

    override fun load() {
        stores = JsonFiles(File(context.filesDir, "data"))
        PlaybackService.onAction = { action -> notifyListeners("mediaAction", JSObject().put("action", action)) }
    }

    /** chooseFolder(): opens the system folder picker. Resolves { uri }, or {} if dismissed. */
    @PluginMethod
    fun chooseFolder(call: PluginCall) {
        startActivityForResult(call, Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "folderChosen")
    }

    @ActivityCallback
    fun folderChosen(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val tree = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || tree == null) {
            call.resolve(JSObject())
            return
        }
        // Without this the grant ends when the app's process does.
        context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        call.resolve(JSObject().put("uri", tree.toString()))
    }

    /** scanLibrary({ root }): resolves { files, ms }, where ms is how long the walk took. */
    @PluginMethod
    fun scanLibrary(call: PluginCall) {
        val root = call.getString("root") ?: return call.reject("No music folder is set")
        val started = SystemClock.elapsedRealtime()
        val files = try {
            MusicFolder(context.contentResolver, Uri.parse(root)).files()
        } catch (e: SecurityException) {
            return call.reject("Woodshed no longer has access to the music folder. Choose it again.")
        } catch (e: RuntimeException) {
            return call.reject("The music folder could not be read. Choose it again.")
        }
        call.resolve(JSObject().put("files", files).put("ms", SystemClock.elapsedRealtime() - started))
    }

    /** readStore({ name }): resolves { data }, the file's text, absent if it does not exist. */
    @PluginMethod
    fun readStore(call: PluginCall) = withStore(call) { name ->
        val text = stores.read(name)
        call.resolve(if (text == null) JSObject() else JSObject().put("data", text))
    }

    /** writeStore({ name, data, backup }): replaces the file, rotating backups if asked. */
    @PluginMethod
    fun writeStore(call: PluginCall) = withStore(call) { name ->
        val data = call.getString("data") ?: return@withStore call.reject("No data to write")
        stores.write(name, data, backup = call.getBoolean("backup", false) == true)
        call.resolve()
    }

    /** quarantineStore({ name }): sets an unreadable file aside so defaults can replace it. */
    @PluginMethod
    fun quarantineStore(call: PluginCall) = withStore(call) { name ->
        stores.quarantine(name)
        call.resolve()
    }

    private fun withStore(call: PluginCall, action: (String) -> Unit) {
        val name = call.getString("name") ?: return call.reject("No store name")
        try {
            action(name)
        } catch (e: Exception) {
            call.reject(e.message ?: "The data file could not be used", e)
        }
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

    /** keepAwake({ on }): holds the screen on, or lets it time out again. */
    @PluginMethod
    fun keepAwake(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        activity.runOnUiThread {
            val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            if (on) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
        }
        call.resolve()
    }

    /** haptic(): one short tick. */
    @PluginMethod
    fun haptic(call: PluginCall) {
        val kind = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
        else HapticFeedbackConstants.VIRTUAL_KEY
        activity.runOnUiThread { bridge.webView.performHapticFeedback(kind) }
        call.resolve()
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
