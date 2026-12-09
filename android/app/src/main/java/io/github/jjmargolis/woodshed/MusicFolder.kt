package io.github.jjmargolis.woodshed

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject

/**
 * Walks a Storage Access Framework tree and lists its audio files.
 *
 * It queries the documents provider directly, one query per folder. DocumentFile would make a
 * query per file for each of name, size and date, which is what makes SAF walks slow.
 */
class MusicFolder(private val resolver: ContentResolver, private val tree: Uri) {

    /** Every audio file under the tree; `key` is its forward-slash path relative to the root. */
    fun files(): JSArray {
        val out = JSArray()
        walk(DocumentsContract.getTreeDocumentId(tree), "", out)
        return out
    }

    private fun walk(folderId: String, folderPath: String, out: JSArray) {
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, folderId)
        val subfolders = ArrayList<Pair<String, String>>()
        val cursor = resolver.query(children, COLUMNS, null, null, null)
            ?: throw IllegalStateException("The music folder could not be read")
        cursor.use { c ->
            while (c.moveToNext()) {
                val id = c.getString(0)
                val name = c.getString(1) ?: continue
                if (name.startsWith(".")) continue
                val path = if (folderPath.isEmpty()) name else "$folderPath/$name"
                if (c.getString(2) == Document.MIME_TYPE_DIR) {
                    subfolders += id to path
                } else if (name.substringAfterLast('.', "").lowercase() in AUDIO_EXTENSIONS) {
                    out.put(
                        JSObject()
                            .put("key", path)
                            .put("name", name.substringBeforeLast('.'))
                            .put("folder", folderPath)
                            .put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString())
                            .put("sizeBytes", c.getLong(3))
                            .put("mtimeMs", c.getLong(4)),
                    )
                }
            }
        }
        for ((id, path) in subfolders) walk(id, path, out)
    }

    private companion object {
        val COLUMNS = arrayOf(
            Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME,
            Document.COLUMN_MIME_TYPE,
            Document.COLUMN_SIZE,
            Document.COLUMN_LAST_MODIFIED,
        )
        val AUDIO_EXTENSIONS = setOf("mp3", "m4a")
    }
}
