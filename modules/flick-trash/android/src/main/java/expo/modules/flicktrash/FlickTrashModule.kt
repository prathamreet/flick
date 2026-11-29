package expo.modules.flicktrash

import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.Settings
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.ACTION_INTENT_SENDER_REQUEST
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.EXTRA_INTENT_SENDER_REQUEST
import androidx.annotation.RequiresApi
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.providers.AppContextProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.Serializable

class TrashContract(
  private val appContextProvider: AppContextProvider
) : AppContextActivityResultContract<TrashContractInput, Boolean> {
  private val contentResolver: ContentResolver
    get() = appContextProvider.appContext.reactContext?.contentResolver
      ?: throw Exceptions.ReactContextLost()

  @RequiresApi(Build.VERSION_CODES.R)
  override fun createIntent(context: Context, input: TrashContractInput): Intent {
    val uris = input.uriStrings.map { Uri.parse(it) }
    val pendingIntent = MediaStore.createTrashRequest(contentResolver, uris, true)
    val intentSenderRequest = IntentSenderRequest.Builder(pendingIntent.intentSender).build()
    return Intent(ACTION_INTENT_SENDER_REQUEST)
      .putExtra(EXTRA_INTENT_SENDER_REQUEST, intentSenderRequest)
  }

  override fun parseResult(input: TrashContractInput, resultCode: Int, intent: Intent?): Boolean {
    return resultCode == Activity.RESULT_OK
  }
}

data class TrashContractInput(val uriStrings: List<String>) : Serializable

class FolderPickerContract : AppContextActivityResultContract<FolderPickerInput, String?> {
  override fun createIntent(context: Context, input: FolderPickerInput): Intent {
    return Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
  }

  override fun parseResult(input: FolderPickerInput, resultCode: Int, intent: Intent?): String? {
    if (resultCode != Activity.RESULT_OK) return null
    return intent?.data?.toString()
  }
}

class FolderPickerInput : Serializable

private data class FolderAccumulator(
  val id: String,
  val title: String,
  var relativePath: String,
  var photoCount: Int = 0,
  var videoCount: Int = 0
)

class FlickTrashModule : Module() {
  companion object {
    private val MEDIA_VIEW_URI_REGEX = Regex("^content://media/[a-zA-Z0-9_]+/(images|video)/media/\\d+$")
  }

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private lateinit var trashLauncher: AppContextActivityResultLauncher<TrashContractInput, Boolean>
  private lateinit var folderLauncher: AppContextActivityResultLauncher<FolderPickerInput, String?>
  private val launcherMutex = Mutex()

  override fun definition() = ModuleDefinition {
    Name("FlickTrash")

    RegisterActivityContracts {
      trashLauncher = registerForActivityResult(TrashContract(this@FlickTrashModule))
      folderLauncher = registerForActivityResult(FolderPickerContract())
    }

    Function("canManageMedia") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        MediaStore.canManageMedia(context)
      } else {
        false
      }
    }

    AsyncFunction("openManageMediaSettings") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        return@AsyncFunction false
      }
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val intent = Intent(Settings.ACTION_REQUEST_MANAGE_MEDIA).apply {
        data = Uri.parse("package:${context.packageName}")
      }
      try {
        activity.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("openMediaAsync") { uriString: String, mediaType: String ->
      if (!uriString.startsWith("content://media/") || !MEDIA_VIEW_URI_REGEX.matches(uriString)) {
        return@AsyncFunction false
      }
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val mime = if (mediaType == "video") "video/*" else "image/*"
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(Uri.parse(uriString), mime)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      try {
        activity.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("moveToTrashAsync") Coroutine { assetId: String ->
      val res = trashBatchInternal(listOf(assetId))
      val status = res.getString("status") ?: "cancelled"
      val trashed = res.getStringArrayList("trashedIds") ?: arrayListOf()
      val notFound = res.getStringArrayList("notFoundIds") ?: arrayListOf()
      when {
        status == "unsupported" -> "unsupported"
        trashed.isNotEmpty() -> "trashed"
        notFound.isNotEmpty() -> "not_found"
        else -> "cancelled"
      }
    }

    AsyncFunction("moveBatchToTrashAsync") Coroutine { assetIds: List<String> ->
      trashBatchInternal(assetIds)
    }

    AsyncFunction("getMediaFoldersAsync") Coroutine { mediaFilter: String ->
      withContext(Dispatchers.IO) {
        queryMediaFolders(mediaFilter)
      }
    }

    AsyncFunction("browseFolderAsync") Coroutine { mediaFilter: String ->
      val treeUriString = launcherMutex.withLock {
        folderLauncher.launch(FolderPickerInput())
      } ?: return@Coroutine null
      withContext(Dispatchers.IO) {
        inspectPickedTreeFolder(treeUriString, mediaFilter)
      }
    }

    AsyncFunction("getFolderMediaAsync") Coroutine { folderId: String, sortOrder: String, mediaFilter: String, limit: Int, afterDateSec: Double, afterId: Double ->
      withContext(Dispatchers.IO) {
        queryFolderMedia(
          folderId = folderId,
          sortOrder = sortOrder,
          mediaFilter = mediaFilter,
          limit = limit.coerceIn(1, 500),
          afterDateSec = afterDateSec.toLong(),
          afterId = afterId.toLong()
        )
      }
    }
  }

  private suspend fun trashBatchInternal(assetIds: List<String>): Bundle {
    val trashedIds = ArrayList<String>()
    val notFoundIds = ArrayList<String>()

    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      return Bundle().apply {
        putString("status", "unsupported")
        putStringArrayList("trashedIds", trashedIds)
        putStringArrayList("notFoundIds", notFoundIds)
      }
    }

    if (assetIds.isEmpty()) {
      return Bundle().apply {
        putString("status", "trashed")
        putStringArrayList("trashedIds", trashedIds)
        putStringArrayList("notFoundIds", notFoundIds)
      }
    }

    val resolvedPairs = withContext(Dispatchers.IO) {
      resolveMediaUris(assetIds, notFoundIds)
    }

    if (resolvedPairs.isEmpty()) {
      return Bundle().apply {
        putString("status", "trashed")
        putStringArrayList("trashedIds", trashedIds)
        putStringArrayList("notFoundIds", notFoundIds)
      }
    }

    var remainingPairs = resolvedPairs
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && MediaStore.canManageMedia(context)) {
      val needsPrompt = ArrayList<Pair<String, Uri>>()
      withContext(Dispatchers.IO) {
        val values = ContentValues().apply {
          put(MediaStore.MediaColumns.IS_TRASHED, 1)
        }
        for (pair in remainingPairs) {
          val ok = try {
            context.contentResolver.update(pair.second, values, null, null) > 0
          } catch (_: Exception) {
            false
          }
          if (ok) {
            trashedIds.add(pair.first)
          } else {
            needsPrompt.add(pair)
          }
        }
      }
      remainingPairs = needsPrompt
    }

    var cancelled = false
    val chunkSize = 100
    var idx = 0
    while (idx < remainingPairs.size) {
      val end = minOf(idx + chunkSize, remainingPairs.size)
      val chunk = remainingPairs.subList(idx, end)
      val uriStrings = chunk.map { it.second.toString() }
      val accepted = try {
        launcherMutex.withLock {
          trashLauncher.launch(TrashContractInput(uriStrings))
        }
      } catch (_: Exception) {
        false
      }
      if (accepted) {
        for (pair in chunk) {
          trashedIds.add(pair.first)
        }
      } else {
        cancelled = true
        break
      }
      idx = end
    }

    val status = when {
      !cancelled -> "trashed"
      trashedIds.isNotEmpty() -> "partial"
      else -> "cancelled"
    }

    return Bundle().apply {
      putString("status", status)
      putStringArrayList("trashedIds", trashedIds)
      putStringArrayList("notFoundIds", notFoundIds)
    }
  }

  private fun externalFilesUri(): Uri = MediaStore.Files.getContentUri("external")

  private fun buildMediaFilterClause(mediaFilter: String): String {
    val typeClause = when (mediaFilter) {
      "photo" -> "${MediaStore.Files.FileColumns.MEDIA_TYPE} = ${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}"
      "video" -> "${MediaStore.Files.FileColumns.MEDIA_TYPE} = ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO}"
      else -> "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (${MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE}, ${MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO})"
    }
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      "$typeClause AND ${MediaStore.MediaColumns.IS_TRASHED} = 0"
    } else {
      typeClause
    }
  }

  private fun hasLikeWildcards(value: String): Boolean {
    return value.indexOf('%') >= 0 || value.indexOf('_') >= 0 || value.indexOf('\\') >= 0
  }

  private fun escapeLikePattern(value: String): String {
    return value
      .replace("\\", "\\\\")
      .replace("%", "\\%")
      .replace("_", "\\_")
  }

  private fun buildFolderFilterClause(folderId: String, mediaFilter: String): Pair<String, Array<String>?> {
    val baseClause = buildMediaFilterClause(mediaFilter)
    if (folderId == "all" || folderId.isBlank()) {
      return Pair(baseClause, null)
    }
    if (folderId.startsWith("tree:")) {
      val payload = folderId.removePrefix("tree:")
      val sep = payload.indexOf(':')
      val volumeId = (if (sep >= 0) payload.substring(0, sep) else "primary").ifBlank { "primary" }
      val subPath = if (sep >= 0) payload.substring(sep + 1).trim('/') else ""
      if (subPath.isEmpty() && volumeId == "primary") {
        return Pair(baseClause, null)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val volumeName = if (volumeId == "primary") {
          MediaStore.VOLUME_EXTERNAL_PRIMARY
        } else {
          volumeId.lowercase()
        }
        if (subPath.isEmpty()) {
          return Pair("$baseClause AND ${MediaStore.MediaColumns.VOLUME_NAME} = ?", arrayOf(volumeName))
        }
        val (likeOp, likeArg) = if (hasLikeWildcards(subPath)) {
          Pair("LIKE ? ESCAPE '\\'", "${escapeLikePattern(subPath)}/%")
        } else {
          Pair("LIKE ?", "$subPath/%")
        }
        return Pair(
          "$baseClause AND ${MediaStore.MediaColumns.VOLUME_NAME} = ? AND ${MediaStore.MediaColumns.RELATIVE_PATH} $likeOp",
          arrayOf(volumeName, likeArg)
        )
      } else {
        @Suppress("DEPRECATION")
        val rootPrefix = if (volumeId == "primary") {
          Environment.getExternalStorageDirectory().absolutePath.trimEnd('/')
        } else {
          "/storage/$volumeId"
        }
        val targetPrefix = if (subPath.isEmpty()) "$rootPrefix/" else "$rootPrefix/$subPath/"
        val (likeOp, likeArg) = if (hasLikeWildcards(targetPrefix)) {
          Pair("LIKE ? ESCAPE '\\'", "${escapeLikePattern(targetPrefix)}%")
        } else {
          Pair("LIKE ?", "$targetPrefix%")
        }
        return Pair("$baseClause AND ${MediaStore.MediaColumns.DATA} $likeOp", arrayOf(likeArg))
      }
    }
    return Pair("$baseClause AND ${MediaStore.Images.Media.BUCKET_ID} = ?", arrayOf(folderId))
  }

  private fun resolveMediaUris(
    assetIds: List<String>,
    notFoundIds: MutableList<String>
  ): List<Pair<String, Uri>> {
    val resolvedMap = LinkedHashMap<String, Uri>()
    val validNumericStrings = ArrayList<String>()

    for (rawId in assetIds) {
      val numeric = rawId.toLongOrNull()
      if (numeric == null) {
        notFoundIds.add(rawId)
      } else {
        validNumericStrings.add(numeric.toString())
      }
    }

    val projection = arrayOf(
      MediaStore.Files.FileColumns._ID,
      MediaStore.Files.FileColumns.MEDIA_TYPE
    )
    val mediaClause = buildMediaFilterClause("all")

    val sqlChunkSize = 200
    var i = 0
    while (i < validNumericStrings.size) {
      val end = minOf(i + sqlChunkSize, validNumericStrings.size)
      val chunk = validNumericStrings.subList(i, end)
      val placeholders = chunk.joinToString(",") { "?" }
      try {
        context.contentResolver.query(
          externalFilesUri(),
          projection,
          "$mediaClause AND ${MediaStore.Files.FileColumns._ID} IN ($placeholders)",
          chunk.toTypedArray(),
          null
        )?.use { cursor ->
          val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID)
          val typeIdx = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns.MEDIA_TYPE)
          while (cursor.moveToNext()) {
            val idLong = cursor.getLong(idIdx)
            val mediaType = cursor.getInt(typeIdx)
            val baseUri = when (mediaType) {
              MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
              MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
              MediaStore.Files.FileColumns.MEDIA_TYPE_AUDIO -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
              else -> externalFilesUri()
            }
            resolvedMap[idLong.toString()] = ContentUris.withAppendedId(baseUri, idLong)
          }
        }
      } catch (_: SecurityException) {
        break
      }
      i = end
    }

    val orderedPairs = ArrayList<Pair<String, Uri>>()
    for (idStr in validNumericStrings) {
      val uri = resolvedMap[idStr]
      if (uri != null) {
        orderedPairs.add(Pair(idStr, uri))
      } else {
        notFoundIds.add(idStr)
      }
    }
    return orderedPairs
  }

  private fun queryMediaFolders(mediaFilter: String): List<Bundle> {
    val pathCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      MediaStore.MediaColumns.RELATIVE_PATH
    } else {
      MediaStore.MediaColumns.DATA
    }
    val projection = arrayOf(
      MediaStore.Images.Media.BUCKET_ID,
      MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
      MediaStore.Files.FileColumns.MEDIA_TYPE,
      pathCol
    )
    val selection = buildMediaFilterClause(mediaFilter)
    val folders = HashMap<String, FolderAccumulator>()

    try {
      context.contentResolver.query(
        externalFilesUri(),
        projection,
        selection,
        null,
        "${MediaStore.Images.Media.BUCKET_DISPLAY_NAME} ASC"
      )?.use { cursor ->
        val bucketIdIdx = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_ID)
        val nameIdx = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
        val typeIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.MEDIA_TYPE)
        val pathIdx = cursor.getColumnIndex(pathCol)

        while (cursor.moveToNext()) {
          val bucketId = if (bucketIdIdx >= 0) cursor.getString(bucketIdIdx) else null
          if (bucketId.isNullOrBlank()) continue
          val rawTitle = if (nameIdx >= 0) cursor.getString(nameIdx) else null
          val title = rawTitle?.takeIf { it.isNotBlank() } ?: "Root Storage"
          val mediaType = if (typeIdx >= 0) cursor.getInt(typeIdx) else 0

          val relPath = if (pathIdx >= 0) {
            val rawPath = cursor.getString(pathIdx).orEmpty()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
              rawPath.trimEnd('/')
            } else {
              File(rawPath).parent?.substringAfter("/0/")?.trim('/') ?: ""
            }
          } else {
            ""
          }

          val acc = folders.getOrPut(bucketId) {
            FolderAccumulator(id = bucketId, title = title, relativePath = relPath)
          }
          if (acc.relativePath.isEmpty() && relPath.isNotEmpty()) {
            acc.relativePath = relPath
          }
          if (mediaType == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO) {
            acc.videoCount++
          } else {
            acc.photoCount++
          }
        }
      }
    } catch (_: SecurityException) {
      return emptyList()
    }

    return folders.values
      .sortedByDescending { it.photoCount + it.videoCount }
      .map { acc ->
        Bundle().apply {
          putString("id", acc.id)
          putString("title", acc.title)
          putString("relativePath", acc.relativePath)
          putInt("photoCount", acc.photoCount)
          putInt("videoCount", acc.videoCount)
          putInt("count", acc.photoCount + acc.videoCount)
        }
      }
  }

  private fun inspectPickedTreeFolder(treeUriString: String, mediaFilter: String): Bundle {
    val treeUri = Uri.parse(treeUriString)
    val docId = runCatching { DocumentsContract.getTreeDocumentId(treeUri) }.getOrNull() ?: "primary:"

    val (volumeId, subPath) = when {
      docId.startsWith("raw:") -> {
        val rawPath = docId.removePrefix("raw:").trimEnd('/')
        val clean = rawPath.substringAfter("/storage/emulated/0/", rawPath).trim('/')
        Pair("primary", clean)
      }
      docId == "downloads" -> Pair("primary", "Download")
      docId == "home" -> Pair("primary", "Documents")
      docId.contains(':') -> {
        val idx = docId.indexOf(':')
        val vol = docId.substring(0, idx).ifBlank { "primary" }
        val sub = docId.substring(idx + 1).trim('/')
        Pair(vol, sub)
      }
      else -> Pair("primary", docId.trim('/'))
    }

    val folderId = if (subPath.isEmpty() && volumeId == "primary") "all" else "tree:$volumeId:$subPath"
    val title = when {
      subPath.isNotEmpty() -> subPath.substringAfterLast('/')
      volumeId == "primary" -> "Internal Storage"
      else -> "Storage ($volumeId)"
    }
    val relativePath = when {
      subPath.isNotEmpty() -> subPath
      volumeId == "primary" -> "All device storage"
      else -> "Volume $volumeId"
    }

    val (selection, selectionArgs) = buildFolderFilterClause(folderId, mediaFilter)
    var photoCount = 0
    var videoCount = 0
    try {
      context.contentResolver.query(
        externalFilesUri(),
        arrayOf(MediaStore.Files.FileColumns.MEDIA_TYPE),
        selection,
        selectionArgs,
        null
      )?.use { cursor ->
        val typeIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.MEDIA_TYPE)
        while (cursor.moveToNext()) {
          val type = if (typeIdx >= 0) cursor.getInt(typeIdx) else 0
          if (type == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO) {
            videoCount++
          } else {
            photoCount++
          }
        }
      }
    } catch (_: SecurityException) {
      // Return zero counts cleanly if storage access was revoked
    }

    return Bundle().apply {
      putString("id", folderId)
      putString("title", title)
      putString("relativePath", relativePath)
      putInt("photoCount", photoCount)
      putInt("videoCount", videoCount)
      putInt("count", photoCount + videoCount)
    }
  }

  private fun queryFolderMedia(
    folderId: String,
    sortOrder: String,
    mediaFilter: String,
    limit: Int,
    afterDateSec: Long,
    afterId: Long
  ): Bundle {
    val (baseSelection, baseArgs) = buildFolderFilterClause(folderId, mediaFilter)
    val hasCursor = afterDateSec >= 0L && afterId >= 0L
    val selection = if (hasCursor) {
      val op = if (sortOrder == "oldest") ">" else "<"
      "$baseSelection AND (${MediaStore.MediaColumns.DATE_MODIFIED} $op ? OR (${MediaStore.MediaColumns.DATE_MODIFIED} = ? AND ${MediaStore.Files.FileColumns._ID} $op ?))"
    } else {
      baseSelection
    }
    val selectionArgs = if (hasCursor) {
      val dateStr = afterDateSec.toString()
      val idStr = afterId.toString()
      (baseArgs?.toList() ?: emptyList()).plus(listOf(dateStr, dateStr, idStr)).toTypedArray()
    } else {
      baseArgs
    }

    val projection = arrayOf(
      MediaStore.Files.FileColumns._ID,
      MediaStore.Files.FileColumns.DISPLAY_NAME,
      MediaStore.Files.FileColumns.MEDIA_TYPE,
      MediaStore.MediaColumns.WIDTH,
      MediaStore.MediaColumns.HEIGHT,
      MediaStore.Images.Media.DATE_TAKEN,
      MediaStore.MediaColumns.DATE_MODIFIED,
      MediaStore.Video.VideoColumns.DURATION,
      MediaStore.Images.Media.BUCKET_ID
    )
    val orderSql = if (sortOrder == "oldest") {
      "${MediaStore.MediaColumns.DATE_MODIFIED} ASC, ${MediaStore.Files.FileColumns._ID} ASC"
    } else {
      "${MediaStore.MediaColumns.DATE_MODIFIED} DESC, ${MediaStore.Files.FileColumns._ID} DESC"
    }

    val assets = ArrayList<Bundle>()
    var remainingCount = 0
    var lastDateSec = afterDateSec
    var lastId = afterId
    var hasNextPage = false

    try {
      val resultCursor = if (hasCursor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val queryArgs = Bundle().apply {
          putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
          if (selectionArgs != null) {
            putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, selectionArgs)
          }
          putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, orderSql)
          putInt(ContentResolver.QUERY_ARG_LIMIT, limit + 1)
        }
        context.contentResolver.query(externalFilesUri(), projection, queryArgs, null)
      } else {
        context.contentResolver.query(
          externalFilesUri(),
          projection,
          selection,
          selectionArgs,
          orderSql
        )
      }

      resultCursor?.use { cursor ->
        remainingCount = if (hasCursor) 0 else cursor.count
        val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID)
        val nameIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
        val typeIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.MEDIA_TYPE)
        val widthIdx = cursor.getColumnIndex(MediaStore.MediaColumns.WIDTH)
        val heightIdx = cursor.getColumnIndex(MediaStore.MediaColumns.HEIGHT)
        val takenIdx = cursor.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
        val modifiedIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
        val durationIdx = cursor.getColumnIndex(MediaStore.Video.VideoColumns.DURATION)
        val bucketIdx = cursor.getColumnIndex(MediaStore.Images.Media.BUCKET_ID)

        var read = 0
        while (read < limit && cursor.moveToNext()) {
          val idLong = cursor.getLong(idIdx)
          val mediaTypeInt = if (typeIdx >= 0) cursor.getInt(typeIdx) else 0
          val isVideo = mediaTypeInt == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO
          val baseUri = if (isVideo) {
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI
          } else {
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI
          }
          val uri = ContentUris.withAppendedId(baseUri, idLong).toString()

          val takenMs = if (takenIdx >= 0) cursor.getLong(takenIdx) else 0L
          val dateModifiedSec = if (modifiedIdx >= 0) cursor.getLong(modifiedIdx).coerceAtLeast(0L) else 0L
          val modifiedMs = dateModifiedSec * 1000L
          val creationTime = if (takenMs > 0L) takenMs else modifiedMs
          val durationSec = if (isVideo && durationIdx >= 0) {
            cursor.getLong(durationIdx).coerceAtLeast(0L) / 1000.0
          } else {
            0.0
          }

          assets.add(
            Bundle().apply {
              putString("id", idLong.toString())
              putString("uri", uri)
              putString("filename", (if (nameIdx >= 0) cursor.getString(nameIdx) else null) ?: "MEDIA_$idLong")
              putInt("width", if (widthIdx >= 0) cursor.getInt(widthIdx) else 0)
              putInt("height", if (heightIdx >= 0) cursor.getInt(heightIdx) else 0)
              putDouble("creationTime", creationTime.toDouble())
              putString("mediaType", if (isVideo) "video" else "photo")
              putDouble("duration", durationSec)
              putString("albumId", if (bucketIdx >= 0) cursor.getString(bucketIdx) ?: "" else "")
            }
          )
          lastDateSec = dateModifiedSec
          lastId = idLong
          read++
        }
        if (hasCursor) {
          hasNextPage = read == limit && cursor.moveToNext()
          remainingCount = read + if (hasNextPage) 1 else 0
        } else {
          hasNextPage = read < remainingCount
        }
      }
    } catch (_: SecurityException) {
      return Bundle().apply {
        putParcelableArrayList("assets", ArrayList())
        putInt("totalCount", 0)
        putBoolean("hasNextPage", false)
        putDouble("lastDateSec", afterDateSec.toDouble())
        putDouble("lastId", afterId.toDouble())
      }
    }

    return Bundle().apply {
      putParcelableArrayList("assets", assets)
      putInt("totalCount", remainingCount)
      putBoolean("hasNextPage", hasNextPage)
      putDouble("lastDateSec", lastDateSec.toDouble())
      putDouble("lastId", lastId.toDouble())
    }
  }
}
