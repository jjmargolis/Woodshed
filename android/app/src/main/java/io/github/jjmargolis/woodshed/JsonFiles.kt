package io.github.jjmargolis.woodshed

import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * The app's JSON data files (settings, library, waveform peaks) in one private directory.
 * Same rules as the desktop store: a write replaces the file atomically, and a backed-up file
 * keeps its five most recent copies, taken at most once every ten minutes.
 */
class JsonFiles(private val dir: File) {

    fun read(name: String): String? = file(name).takeIf { it.exists() }?.readText()

    @Synchronized
    fun write(name: String, text: String, backup: Boolean) {
        val target = file(name)
        dir.mkdirs()
        if (backup) backUp(target)
        val tmp = File(dir, "$name.tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(target)) throw IllegalStateException("Could not replace $name")
    }

    /** Moves an unreadable file out of the way, keeping it for inspection. */
    @Synchronized
    fun quarantine(name: String) {
        val target = file(name)
        if (target.exists()) target.renameTo(File(dir, "$name.corrupt-${stamp()}"))
    }

    private fun file(name: String): File {
        require(NAME.matches(name)) { "Not a data file name: $name" }
        return File(dir, name)
    }

    private fun backUp(target: File) {
        if (!target.exists()) return
        val backups = File(dir, "backups").apply { mkdirs() }
        val base = target.nameWithoutExtension
        val existing = backups.listFiles { f -> f.name.startsWith("$base-") && f.name.endsWith(".json") }
            ?.sortedBy { it.name } ?: emptyList()
        val newest = existing.lastOrNull()
        if (newest != null && System.currentTimeMillis() - newest.lastModified() < BACKUP_MIN_INTERVAL_MS) return
        target.copyTo(File(backups, "$base-${stamp()}.json"), overwrite = true)
        existing.dropLast(KEEP_BACKUPS - 1).forEach { it.delete() }
    }

    private fun stamp() = SimpleDateFormat("yyyy-MM-dd'T'HH-mm-ss", Locale.US).format(Date())

    private companion object {
        val NAME = Regex("[a-z]+\\.json")
        const val BACKUP_MIN_INTERVAL_MS = 10 * 60 * 1000L
        const val KEEP_BACKUPS = 5
    }
}
