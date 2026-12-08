const {
  withAndroidManifest,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DOWNLOAD_RECEIVER_NAME = '.UpdateDownloadReceiver';
const PACKAGE_REPLACED_RECEIVER_NAME = '.UpdatePackageReplacedReceiver';
const PACKAGE_REGISTER_MARKER = 'add(UpdateDownloaderPackage())';
const STARTUP_PRUNE_MARKER = 'UpdateDownloadHelper.pruneOnStartupAsync(this)';
const PROGUARD_MARKER = '# [project_s] Background update downloader keep rules';

const PROGUARD_RULES = `
${PROGUARD_MARKER}
-keep class com.iiserb.project_s.UpdateDownloaderModule { *; }
-keep class com.iiserb.project_s.UpdateDownloaderPackage { *; }
-keep class com.iiserb.project_s.UpdateDownloadReceiver { *; }
-keep class com.iiserb.project_s.UpdatePackageReplacedReceiver { *; }
-keep class com.iiserb.project_s.UpdateDownloadHelper { *; }
-keep class com.iiserb.project_s.UpdateDownloadSnapshot { *; }
`;

const HELPER_KT = `package com.iiserb.project_s

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

data class UpdateDownloadSnapshot(
  val state: String,
  val progress: Double,
  val bytesDownloaded: Long,
  val totalBytes: Long,
  val finalPath: String,
  val errorMessage: String,
  val notificationPosted: Boolean,
  val version: String
)

object UpdateDownloadHelper {
  private const val PREFS_NAME = "project_s_update_downloader"
  private const val KEY_DOWNLOAD_ID = "download_id"
  private const val KEY_VERSION = "version"
  private const val KEY_RELEASE_NAME = "release_name"
  private const val KEY_EXPECTED_SIZE = "expected_size"
  private const val KEY_EXPECTED_SHA256 = "expected_sha256"
  private const val KEY_APK_URL = "apk_url"
  private const val KEY_TEMP_RELATIVE_PATH = "temp_relative_path"
  private const val KEY_FINAL_FILE_PATH = "final_file_path"
  private const val KEY_STATUS = "status"
  private const val KEY_ERROR_MESSAGE = "error_message"
  private const val KEY_NOTIFIED_VERSION = "notified_version"

  private const val GITHUB_OWNER = "abhay-bhagat-319"
  private const val GITHUB_REPO = "Project_S"
  private const val NOTIFICATION_CHANNEL_ID = "app-updates"
  private const val NOTIFICATION_TAG = "project-s-native-update"
  private const val NOTIFICATION_ID = 10042
  private const val MIN_APK_BYTES = 1024L * 1024L

  private val LOCK = Any()
  val EXECUTOR = Executors.newSingleThreadExecutor()

  fun cleanVersion(version: String): String {
    return version
      .replace(Regex("^v", RegexOption.IGNORE_CASE), "")
      .replace(Regex("[^0-9A-Za-z._-]"), "")
      .trim()
  }

  fun isNewerVersion(candidateVersion: String, baseVersion: String): Boolean {
    val cleanCandidate = cleanVersion(candidateVersion)
    val cleanBase = cleanVersion(baseVersion)
    if (cleanCandidate.isEmpty() || cleanBase.isEmpty()) return false
    if (cleanCandidate == cleanBase) return false

    val candidateSplit = cleanCandidate.split("-", limit = 2)
    val baseSplit = cleanBase.split("-", limit = 2)
    val candidateCore = candidateSplit[0]
    val baseCore = baseSplit[0]
    val candidatePre = if (candidateSplit.size > 1) candidateSplit[1] else ""
    val basePre = if (baseSplit.size > 1) baseSplit[1] else ""

    val candidateParts = candidateCore.split(".").map { it.toIntOrNull() ?: 0 }
    val baseParts = baseCore.split(".").map { it.toIntOrNull() ?: 0 }
    val maxLen = maxOf(candidateParts.size, baseParts.size)

    for (i in 0 until maxLen) {
      val c = candidateParts.getOrElse(i) { 0 }
      val b = baseParts.getOrElse(i) { 0 }
      if (c > b) return true
      if (c < b) return false
    }

    if (candidatePre.isEmpty() && basePre.isNotEmpty()) return true
    if (candidatePre.isNotEmpty() && basePre.isEmpty()) return false
    if (candidatePre.isNotEmpty() && basePre.isNotEmpty()) {
      return candidatePre.compareTo(basePre) > 0
    }
    return false
  }

  fun getInstalledVersionName(context: Context): String {
    return try {
      val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.getPackageInfo(
          context.packageName,
          PackageManager.PackageInfoFlags.of(0)
        )
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(context.packageName, 0)
      }
      pkgInfo.versionName ?: ""
    } catch (_: Exception) {
      ""
    }
  }

  fun isValidSha256(hash: String?): Boolean {
    return !hash.isNullOrBlank() && Regex("^[a-fA-F0-9]{64}$").matches(hash.trim())
  }

  fun isTrustedApkUrl(rawUrl: String?): Boolean {
    if (rawUrl.isNullOrBlank()) return false
    val uri = try {
      Uri.parse(rawUrl.trim())
    } catch (_: Exception) {
      return false
    }
    if (!"https".equals(uri.scheme, ignoreCase = true)) return false
    if (!uri.userInfo.isNullOrEmpty()) return false
    val host = (uri.host ?: "").lowercase()
    val rawPath = uri.path ?: "/"
    if (rawPath.contains("..")) return false

    val expectedRepoPrefix = "/" + GITHUB_OWNER.lowercase() + "/" + GITHUB_REPO.lowercase() + "/releases/download/"
    if (host == "github.com" && rawPath.lowercase().startsWith(expectedRepoPrefix)) {
      return true
    }

    return host == "objects.githubusercontent.com" || host == "release-assets.githubusercontent.com"
  }

  fun getFinalApkFile(context: Context, cleanVer: String): File {
    val updatesDir = File(context.filesDir, "updates")
    return File(updatesDir, "Project_S-v$cleanVer.apk")
  }

  fun getExternalTempRelativePath(cleanVer: String): String {
    return "updates/Project_S-v$cleanVer.apk.tmp"
  }

  private fun getExternalTempFile(context: Context, relativePath: String): File? {
    val downloadsDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: return null
    return File(downloadsDir, relativePath)
  }

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun matchesActiveDownload(context: Context, downloadId: Long): Boolean {
    if (downloadId <= 0L) return false
    synchronized(LOCK) {
      return prefs(context).getLong(KEY_DOWNLOAD_ID, -1L) == downloadId
    }
  }

  fun hasValidApkMagicBytes(file: File): Boolean {
    if (!file.exists() || !file.isFile || file.length() < 4L) return false
    return try {
      FileInputStream(file).use { input ->
        val header = ByteArray(4)
        val read = input.read(header)
        read == 4 &&
          header[0] == 0x50.toByte() &&
          header[1] == 0x4B.toByte() &&
          header[2] == 0x03.toByte() &&
          header[3] == 0x04.toByte()
      }
    } catch (_: Exception) {
      false
    }
  }

  fun computeFileSha256(file: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(65536)
    FileInputStream(file).use { input ->
      while (true) {
        val read = input.read(buffer)
        if (read == -1) break
        md.update(buffer, 0, read)
      }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  fun isVerifiedApkFile(file: File, expectedSize: Long, expectedSha256: String): Boolean {
    if (!file.exists() || !file.isFile) return false
    val length = file.length()
    if (expectedSize > 0L) {
      if (length != expectedSize) return false
    } else if (length < 5L * 1024L * 1024L) {
      return false
    }
    if (!hasValidApkMagicBytes(file)) return false
    return try {
      computeFileSha256(file).equals(expectedSha256.trim(), ignoreCase = true)
    } catch (_: Exception) {
      false
    }
  }

  fun pruneOnStartupAsync(context: Context) {
    val appCtx = context.applicationContext
    EXECUTOR.execute {
      try {
        val installed = getInstalledVersionName(appCtx)
        if (installed.isNotBlank()) {
          pruneInstalledUpdates(appCtx, installed)
        }
      } catch (_: Exception) {
      }
    }
  }

  /**
   * Deletes all cached APKs and temporary staging files for versions <= currentVersion,
   * cancels obsolete DownloadManager tasks, and clears stale install notifications.
   */
  fun pruneInstalledUpdates(context: Context, currentVersion: String? = null): Int {
    val resolvedCurrent = cleanVersion(
      if (!currentVersion.isNullOrBlank()) currentVersion else getInstalledVersionName(context)
    )
    if (resolvedCurrent.isEmpty()) return 0

    var deletedCount = 0
    val apkVersionRegex = Regex("^Project_S-v([0-9A-Za-z._-]+)\\\\.apk(?:\\\\.(?:tmp|stage))?$", RegexOption.IGNORE_CASE)

    synchronized(LOCK) {
      val sp = prefs(context)
      val savedVer = cleanVersion(sp.getString(KEY_VERSION, "") ?: "")
      val existingId = sp.getLong(KEY_DOWNLOAD_ID, -1L)

      val savedIsObsolete = savedVer.isNotEmpty() && !isNewerVersion(savedVer, resolvedCurrent)
      var hasLiveDownload = false

      if (!savedIsObsolete && existingId > 0L) {
        try {
          val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
          dm.query(DownloadManager.Query().setFilterById(existingId))?.use { cursor ->
            if (cursor.moveToFirst()) {
              val st = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
              hasLiveDownload =
                st == DownloadManager.STATUS_PENDING ||
                st == DownloadManager.STATUS_RUNNING ||
                st == DownloadManager.STATUS_PAUSED ||
                st == DownloadManager.STATUS_SUCCESSFUL
            }
          }
        } catch (_: Exception) {
        }
      }

      if (savedIsObsolete) {
        if (existingId > 0L) {
          try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.remove(existingId)
          } catch (_: Exception) {}
        }
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
        sp.edit().clear().apply()
      }

      val dirsToScan = mutableListOf<File>(
        File(context.filesDir, "updates"),
        File(context.cacheDir, "updates")
      )
      context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)?.let { extDownloads ->
        dirsToScan.add(File(extDownloads, "updates"))
      }

      val activeTempRel = sp.getString(KEY_TEMP_RELATIVE_PATH, "") ?: ""
      val activeTempFile = if (!savedIsObsolete && hasLiveDownload && activeTempRel.isNotEmpty()) {
        getExternalTempFile(context, activeTempRel)
      } else {
        null
      }

      for (dir in dirsToScan) {
        if (!dir.exists() || !dir.isDirectory) continue
        dir.listFiles()?.forEach { f ->
          if (activeTempFile != null && f.absolutePath == activeTempFile.absolutePath) {
            return@forEach
          }
          val match = apkVersionRegex.find(f.name)
          val shouldDelete = when {
            f.name.endsWith(".stage", ignoreCase = true) -> true
            f.name.endsWith(".tmp", ignoreCase = true) -> {
              val fileVer = match?.groupValues?.getOrNull(1) ?: ""
              !hasLiveDownload || fileVer.isEmpty() || !isNewerVersion(fileVer, resolvedCurrent) || fileVer != savedVer
            }
            match != null -> {
              val fileVer = match.groupValues[1]
              !isNewerVersion(fileVer, resolvedCurrent)
            }
            else -> true
          }

          if (shouldDelete && f.delete()) {
            deletedCount++
          }
        }
      }
    }

    return deletedCount
  }

  fun canRequestPackageInstalls(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.packageManager.canRequestPackageInstalls()
    } else {
      true
    }
  }

  fun openUnknownAppSourcesSettings(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    return try {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:" + context.packageName)
      ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      try {
        val fallback = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(fallback)
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  fun installVerifiedApk(
    context: Context,
    version: String,
    expectedSha256: String?
  ): Map<String, Any> {
    val cleanVer = cleanVersion(version)
    require(cleanVer.isNotEmpty()) { "Invalid update version tag." }

    val sp = prefs(context)
    val resolvedSha = when {
      isValidSha256(expectedSha256) -> expectedSha256!!.trim().lowercase()
      cleanVersion(sp.getString(KEY_VERSION, "") ?: "") == cleanVer ->
        (sp.getString(KEY_EXPECTED_SHA256, "") ?: "").trim().lowercase()
      else -> ""
    }

    require(isValidSha256(resolvedSha)) {
      "Missing SHA-256 checksum for v$cleanVer. Please check for updates and try again."
    }

    val expectedSize = if (cleanVersion(sp.getString(KEY_VERSION, "") ?: "") == cleanVer) {
      sp.getLong(KEY_EXPECTED_SIZE, 0L)
    } else {
      0L
    }

    val apkFile = getFinalApkFile(context, cleanVer)
    if (!isVerifiedApkFile(apkFile, expectedSize, resolvedSha)) {
      if (apkFile.exists()) {
        apkFile.delete()
      }
      throw IllegalStateException(
        "Cached APK file not found or failed SHA-256 integrity verification. Please download the update again."
      )
    }

    if (!canRequestPackageInstalls(context)) {
      openUnknownAppSourcesSettings(context)
      return mapOf(
        "launched" to false,
        "needsInstallPermission" to true
      )
    }

    val contentUri = FileProvider.getUriForFile(
      context,
      context.packageName + ".FileSystemFileProvider",
      apkFile
    )
    val installIntent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(contentUri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(installIntent)

    return mapOf(
      "launched" to true,
      "needsInstallPermission" to false
    )
  }

  fun enqueueDownload(
    context: Context,
    url: String,
    version: String,
    releaseName: String,
    expectedSize: Long,
    expectedSha256: String
  ): Map<String, Any> {
    require(isTrustedApkUrl(url)) { "Untrusted APK download URL rejected." }
    require(isValidSha256(expectedSha256)) {
      "Cannot verify update integrity: missing SHA-256 checksum for this release."
    }

    val cleanVer = cleanVersion(version)
    require(cleanVer.isNotEmpty()) { "Invalid update version tag." }
    val normalizedSha = expectedSha256.trim().lowercase()
    val finalFile = getFinalApkFile(context, cleanVer)
    val relTempPath = getExternalTempRelativePath(cleanVer)

    synchronized(LOCK) {
      // 1. Check if already verified on internal disk
      if (isVerifiedApkFile(finalFile, expectedSize, normalizedSha)) {
        val posted = prefs(context).getString(KEY_NOTIFIED_VERSION, "") == cleanVer
        prefs(context).edit()
          .putString(KEY_VERSION, cleanVer)
          .putString(KEY_RELEASE_NAME, releaseName)
          .putLong(KEY_EXPECTED_SIZE, expectedSize)
          .putString(KEY_EXPECTED_SHA256, normalizedSha)
          .putString(KEY_FINAL_FILE_PATH, finalFile.absolutePath)
          .putString(KEY_STATUS, "READY")
          .putString(KEY_ERROR_MESSAGE, "")
          .apply()

        val notifiedNow = if (!posted) {
          showInstallReadyNotification(context, cleanVer, releaseName, finalFile)
        } else {
          true
        }

        return mapOf(
          "alreadyCompleted" to true,
          "attached" to false,
          "downloadId" to -1L,
          "finalPath" to Uri.fromFile(finalFile).toString(),
          "notificationPosted" to notifiedNow
        )
      }

      val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val sp = prefs(context)
      val existingId = sp.getLong(KEY_DOWNLOAD_ID, -1L)
      val existingVer = sp.getString(KEY_VERSION, "") ?: ""
      val existingUrl = sp.getString(KEY_APK_URL, "") ?: ""
      val existingSha = sp.getString(KEY_EXPECTED_SHA256, "") ?: ""

      // 2. Attach to existing live DownloadManager task for the same verified update
      if (existingId > 0L && existingVer == cleanVer && existingUrl == url && existingSha == normalizedSha) {
        val snap = inspectDownloadManagerStatusLocked(context, dm, existingId)
        if (snap.state == "PENDING" || snap.state == "RUNNING" || snap.state == "PAUSED") {
          return mapOf(
            "alreadyCompleted" to false,
            "attached" to true,
            "downloadId" to existingId,
            "finalPath" to Uri.fromFile(finalFile).toString(),
            "notificationPosted" to false
          )
        }
        if (snap.state == "READY") {
          return mapOf(
            "alreadyCompleted" to true,
            "attached" to true,
            "downloadId" to existingId,
            "finalPath" to Uri.fromFile(finalFile).toString(),
            "notificationPosted" to snap.notificationPosted
          )
        }
      }

      // 3. Cancel stale previous download if any and stage a clean download
      if (existingId > 0L) {
        try {
          dm.remove(existingId)
        } catch (_: Exception) {}
      }

      val tempFile = getExternalTempFile(context, relTempPath)
        ?: throw IllegalStateException("External downloads storage is unavailable.")
      val extUpdatesDir = tempFile.parentFile
      extUpdatesDir?.mkdirs()
      // Remove any leftover .tmp files from previous attempts
      extUpdatesDir?.listFiles()?.forEach { f ->
        f.delete()
      }
      finalFile.parentFile?.mkdirs()

      val request = DownloadManager.Request(Uri.parse(url))
        .setTitle("Project_S v$cleanVer")
        .setDescription("Downloading app update...")
        .setMimeType("application/vnd.android.package-archive")
        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
        .setAllowedOverMetered(true)
        .setAllowedOverRoaming(true)
        .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, relTempPath)

      val newDownloadId = dm.enqueue(request)

      sp.edit()
        .putLong(KEY_DOWNLOAD_ID, newDownloadId)
        .putString(KEY_VERSION, cleanVer)
        .putString(KEY_RELEASE_NAME, releaseName)
        .putLong(KEY_EXPECTED_SIZE, expectedSize)
        .putString(KEY_EXPECTED_SHA256, normalizedSha)
        .putString(KEY_APK_URL, url)
        .putString(KEY_TEMP_RELATIVE_PATH, relTempPath)
        .putString(KEY_FINAL_FILE_PATH, finalFile.absolutePath)
        .putString(KEY_STATUS, "ENQUEUED")
        .putString(KEY_ERROR_MESSAGE, "")
        .remove(KEY_NOTIFIED_VERSION)
        .apply()

      return mapOf(
        "alreadyCompleted" to false,
        "attached" to false,
        "downloadId" to newDownloadId,
        "finalPath" to Uri.fromFile(finalFile).toString(),
        "notificationPosted" to false
      )
    }
  }

  fun getDownloadState(context: Context, version: String): UpdateDownloadSnapshot {
    val requestedVer = cleanVersion(version)
    synchronized(LOCK) {
      val sp = prefs(context)
      val savedVer = cleanVersion(sp.getString(KEY_VERSION, "") ?: "")
      val targetVer = if (requestedVer.isNotEmpty()) requestedVer else savedVer
      if (targetVer.isEmpty()) {
        return UpdateDownloadSnapshot(
          state = "NONE",
          progress = 0.0,
          bytesDownloaded = 0L,
          totalBytes = 0L,
          finalPath = "",
          errorMessage = "",
          notificationPosted = false,
          version = ""
        )
      }

      val expectedSize = sp.getLong(KEY_EXPECTED_SIZE, 0L)
      val expectedSha = sp.getString(KEY_EXPECTED_SHA256, "") ?: ""
      val finalFile = getFinalApkFile(context, targetVer)

      if (savedVer != targetVer) {
        return UpdateDownloadSnapshot(
          state = "NONE",
          progress = 0.0,
          bytesDownloaded = 0L,
          totalBytes = 0L,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = targetVer
        )
      }

      if (isValidSha256(expectedSha) && isVerifiedApkFile(finalFile, expectedSize, expectedSha)) {
        val notified = sp.getString(KEY_NOTIFIED_VERSION, "") == targetVer
        return UpdateDownloadSnapshot(
          state = "READY",
          progress = 1.0,
          bytesDownloaded = finalFile.length(),
          totalBytes = finalFile.length(),
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = notified,
          version = targetVer
        )
      }

      val status = sp.getString(KEY_STATUS, "NONE") ?: "NONE"
      val downloadId = sp.getLong(KEY_DOWNLOAD_ID, -1L)

      if (status == "FAILED") {
        return UpdateDownloadSnapshot(
          state = "FAILED",
          progress = 0.0,
          bytesDownloaded = 0L,
          totalBytes = 0L,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = sp.getString(KEY_ERROR_MESSAGE, "Download failed.") ?: "Download failed.",
          notificationPosted = false,
          version = targetVer
        )
      }

      if (downloadId <= 0L) {
        return UpdateDownloadSnapshot(
          state = "NONE",
          progress = 0.0,
          bytesDownloaded = 0L,
          totalBytes = 0L,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = targetVer
        )
      }

      val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      return inspectDownloadManagerStatusLocked(context, dm, downloadId)
    }
  }

  private fun inspectDownloadManagerStatusLocked(
    context: Context,
    dm: DownloadManager,
    downloadId: Long
  ): UpdateDownloadSnapshot {
    val sp = prefs(context)
    val cleanVer = cleanVersion(sp.getString(KEY_VERSION, "") ?: "")
    val finalFile = getFinalApkFile(context, cleanVer)
    val expectedSize = sp.getLong(KEY_EXPECTED_SIZE, 0L)
    val query = DownloadManager.Query().setFilterById(downloadId)

    dm.query(query)?.use { cursor ->
      if (!cursor.moveToFirst()) {
        val status = sp.getString(KEY_STATUS, "NONE") ?: "NONE"
        return if (status == "READY" && finalFile.exists()) {
          UpdateDownloadSnapshot(
            state = "READY",
            progress = 1.0,
            bytesDownloaded = finalFile.length(),
            totalBytes = finalFile.length(),
            finalPath = Uri.fromFile(finalFile).toString(),
            errorMessage = "",
            notificationPosted = sp.getString(KEY_NOTIFIED_VERSION, "") == cleanVer,
            version = cleanVer
          )
        } else {
          UpdateDownloadSnapshot(
            state = "FAILED",
            progress = 0.0,
            bytesDownloaded = 0L,
            totalBytes = 0L,
            finalPath = Uri.fromFile(finalFile).toString(),
            errorMessage = "Download was cancelled or removed.",
            notificationPosted = false,
            version = cleanVer
          )
        }
      }

      val dmStatus = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
      val bytesSoFar = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
      val totalCol = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
      val localUriIdx = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)
      val localUriStr = if (localUriIdx >= 0) cursor.getString(localUriIdx) else null
      val knownTotal = if (totalCol > 0L) totalCol else if (expectedSize > 0L) expectedSize else 0L
      val fraction = if (knownTotal > 0L) {
        (bytesSoFar.toDouble() / knownTotal.toDouble()).coerceIn(0.0, 0.99)
      } else if (bytesSoFar > 0L) {
        0.05
      } else {
        0.01
      }
      val reportedTotal = if (knownTotal > 0L) knownTotal else bytesSoFar

      return when (dmStatus) {
        DownloadManager.STATUS_PENDING -> UpdateDownloadSnapshot(
          state = "PENDING",
          progress = fraction.coerceAtLeast(0.01),
          bytesDownloaded = bytesSoFar,
          totalBytes = reportedTotal,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = cleanVer
        )
        DownloadManager.STATUS_RUNNING -> UpdateDownloadSnapshot(
          state = "RUNNING",
          progress = fraction.coerceAtLeast(0.01),
          bytesDownloaded = bytesSoFar,
          totalBytes = reportedTotal,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = cleanVer
        )
        DownloadManager.STATUS_PAUSED -> UpdateDownloadSnapshot(
          state = "PAUSED",
          progress = fraction.coerceAtLeast(0.01),
          bytesDownloaded = bytesSoFar,
          totalBytes = reportedTotal,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = cleanVer
        )
        DownloadManager.STATUS_SUCCESSFUL -> verifyAndPromoteLocked(context, dm, downloadId, localUriStr)
        DownloadManager.STATUS_FAILED -> {
          val reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
          val err = "Download failed (code $reason)."
          failDownloadLocked(context, dm, downloadId, err)
        }
        else -> UpdateDownloadSnapshot(
          state = "PENDING",
          progress = 0.01,
          bytesDownloaded = bytesSoFar,
          totalBytes = reportedTotal,
          finalPath = Uri.fromFile(finalFile).toString(),
          errorMessage = "",
          notificationPosted = false,
          version = cleanVer
        )
      }
    }

    return UpdateDownloadSnapshot(
      state = "NONE",
      progress = 0.0,
      bytesDownloaded = 0L,
      totalBytes = 0L,
      finalPath = Uri.fromFile(finalFile).toString(),
      errorMessage = "",
      notificationPosted = false,
      version = cleanVer
    )
  }

  fun verifyAndPromoteIfComplete(context: Context, completedId: Long): UpdateDownloadSnapshot {
    synchronized(LOCK) {
      val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      return inspectDownloadManagerStatusLocked(context, dm, completedId)
    }
  }

  private fun verifyAndPromoteLocked(
    context: Context,
    dm: DownloadManager,
    downloadId: Long,
    localUriStr: String? = null
  ): UpdateDownloadSnapshot {
    val sp = prefs(context)
    val cleanVer = cleanVersion(sp.getString(KEY_VERSION, "") ?: "")
    val releaseName = sp.getString(KEY_RELEASE_NAME, "") ?: ""
    val expectedSize = sp.getLong(KEY_EXPECTED_SIZE, 0L)
    val expectedSha = sp.getString(KEY_EXPECTED_SHA256, "") ?: ""
    val relTempPath = sp.getString(KEY_TEMP_RELATIVE_PATH, getExternalTempRelativePath(cleanVer))
      ?: getExternalTempRelativePath(cleanVer)
    val finalFile = getFinalApkFile(context, cleanVer)

    // Already promoted earlier?
    if (isValidSha256(expectedSha) && isVerifiedApkFile(finalFile, expectedSize, expectedSha)) {
      try {
        dm.remove(downloadId)
      } catch (_: Exception) {}
      val posted = if (sp.getString(KEY_NOTIFIED_VERSION, "") != cleanVer) {
        showInstallReadyNotification(context, cleanVer, releaseName, finalFile)
      } else {
        true
      }
      return UpdateDownloadSnapshot(
        state = "READY",
        progress = 1.0,
        bytesDownloaded = finalFile.length(),
        totalBytes = finalFile.length(),
        finalPath = Uri.fromFile(finalFile).toString(),
        errorMessage = "",
        notificationPosted = posted,
        version = cleanVer
      )
    }

    val candidateFromPath = getExternalTempFile(context, relTempPath)
    val tempFile = if (candidateFromPath != null && candidateFromPath.exists()) {
      candidateFromPath
    } else if (!localUriStr.isNullOrBlank()) {
      Uri.parse(localUriStr).path?.let { File(it) } ?: candidateFromPath
    } else {
      candidateFromPath
    }
    if (tempFile == null || !tempFile.exists() || tempFile.length() < MIN_APK_BYTES) {
      tempFile?.delete()
      return failDownloadLocked(context, dm, downloadId, "Downloaded APK package is corrupted or incomplete.")
    }

    if (expectedSize > 0L && tempFile.length() != expectedSize) {
      tempFile.delete()
      return failDownloadLocked(context, dm, downloadId, "Downloaded APK size does not match release asset metadata.")
    }

    if (!hasValidApkMagicBytes(tempFile)) {
      tempFile.delete()
      return failDownloadLocked(context, dm, downloadId, "Downloaded file is not a valid Android package archive.")
    }

    if (!isValidSha256(expectedSha)) {
      tempFile.delete()
      return failDownloadLocked(context, dm, downloadId, "Missing expected SHA-256 checksum for update.")
    }

    val actualSha = try {
      computeFileSha256(tempFile)
    } catch (_: Exception) {
      ""
    }
    if (!actualSha.equals(expectedSha.trim(), ignoreCase = true)) {
      tempFile.delete()
      return failDownloadLocked(context, dm, downloadId, "Downloaded APK failed SHA-256 integrity verification.")
    }

    val updatesDir = finalFile.parentFile!!
    updatesDir.mkdirs()
    val stageFile = File(updatesDir, finalFile.name + ".stage")
    try {
      FileInputStream(tempFile).use { input ->
        FileOutputStream(stageFile).use { output ->
          val buffer = ByteArray(65536)
          while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            output.write(buffer, 0, read)
          }
          output.fd.sync()
        }
      }

      if (finalFile.exists()) {
        finalFile.delete()
      }
      if (!stageFile.renameTo(finalFile)) {
        throw IllegalStateException("Could not move verified APK to internal updates directory.")
      }
    } catch (e: Exception) {
      stageFile.delete()
      return failDownloadLocked(context, dm, downloadId, e.message ?: "Failed storing verified APK.")
    } finally {
      tempFile.delete()
    }

    // Remove older APK files in internal updates dir and external downloads updates dir
    updatesDir.listFiles()?.forEach { f ->
      if (f.name != finalFile.name) {
        f.delete()
      }
    }
    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)?.let { extDownloads ->
      File(extDownloads, "updates").listFiles()?.forEach { f ->
        f.delete()
      }
    }

    try {
      dm.remove(downloadId)
    } catch (_: Exception) {}

    sp.edit()
      .putString(KEY_STATUS, "READY")
      .putString(KEY_ERROR_MESSAGE, "")
      .putString(KEY_FINAL_FILE_PATH, finalFile.absolutePath)
      .apply()

    val notificationPosted = showInstallReadyNotification(context, cleanVer, releaseName, finalFile)

    return UpdateDownloadSnapshot(
      state = "READY",
      progress = 1.0,
      bytesDownloaded = finalFile.length(),
      totalBytes = finalFile.length(),
      finalPath = Uri.fromFile(finalFile).toString(),
      errorMessage = "",
      notificationPosted = notificationPosted,
      version = cleanVer
    )
  }

  private fun failDownloadLocked(
    context: Context,
    dm: DownloadManager,
    downloadId: Long,
    message: String
  ): UpdateDownloadSnapshot {
    try {
      dm.remove(downloadId)
    } catch (_: Exception) {}
    val sp = prefs(context)
    val cleanVer = cleanVersion(sp.getString(KEY_VERSION, "") ?: "")
    sp.edit()
      .putString(KEY_STATUS, "FAILED")
      .putString(KEY_ERROR_MESSAGE, message)
      .apply()
    val finalPath = sp.getString(KEY_FINAL_FILE_PATH, "") ?: ""
    return UpdateDownloadSnapshot(
      state = "FAILED",
      progress = 0.0,
      bytesDownloaded = 0L,
      totalBytes = 0L,
      finalPath = if (finalPath.isNotEmpty()) Uri.fromFile(File(finalPath)).toString() else "",
      errorMessage = message,
      notificationPosted = false,
      version = cleanVer
    )
  }

  fun cancelAndClear(context: Context) {
    synchronized(LOCK) {
      val sp = prefs(context)
      val existingId = sp.getLong(KEY_DOWNLOAD_ID, -1L)
      if (existingId > 0L) {
        try {
          val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
          dm.remove(existingId)
        } catch (_: Exception) {}
      }
      context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)?.let { dir ->
        File(dir, "updates").deleteRecursively()
      }
      File(context.filesDir, "updates").deleteRecursively()
      File(context.cacheDir, "updates").deleteRecursively()
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
      sp.edit().clear().apply()
    }
  }

  fun showInstallReadyNotification(
    context: Context,
    cleanVer: String,
    releaseName: String,
    apkFile: File
  ): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) return false
    }

    val notificationManager =
      context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        NOTIFICATION_CHANNEL_ID,
        "App Updates",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Notifications for new version updates and installations"
        enableVibration(true)
        vibrationPattern = longArrayOf(0L, 250L, 250L, 250L)
        setShowBadge(true)
      }
      notificationManager.createNotificationChannel(channel)
    }

    val canInstallDirectly = canRequestPackageInstalls(context)

    val installIntent = if (canInstallDirectly) {
      try {
        val contentUri = FileProvider.getUriForFile(
          context,
          context.packageName + ".FileSystemFileProvider",
          apkFile
        )
        Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(contentUri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
      } catch (_: Exception) {
        null
      }
    } else {
      null
    }

    val launchAppInstallIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra("project_s_update_action", "INSTALL_UPDATE")
      putExtra("project_s_update_version", cleanVer)
    }

    val targetIntent = if (installIntent != null && installIntent.resolveActivity(context.packageManager) != null) {
      installIntent
    } else {
      launchAppInstallIntent
    }

    if (targetIntent == null) return false

    val pendingIntent = PendingIntent.getActivity(
      context,
      NOTIFICATION_ID,
      targetIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val smallIcon = context.resources
      .getIdentifier("notification_icon", "drawable", context.packageName)
      .takeIf { it != 0 } ?: android.R.drawable.stat_sys_download_done

    val title = "Update Ready to Install"
    val body = if (releaseName.isNotBlank() && releaseName != "v$cleanVer" && releaseName != cleanVer) {
      "v$cleanVer ($releaseName) is downloaded and verified. Tap to install now!"
    } else {
      "Project_S v$cleanVer has been downloaded and verified. Tap to install now!"
    }

    val notification = NotificationCompat.Builder(context, NOTIFICATION_CHANNEL_ID)
      .setSmallIcon(smallIcon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .addAction(0, "Install Now", pendingIntent)
      .build()

    NotificationManagerCompat.from(context).notify(NOTIFICATION_TAG, NOTIFICATION_ID, notification)
    prefs(context).edit().putString(KEY_NOTIFIED_VERSION, cleanVer).apply()
    return true
  }
}
`;

const RECEIVER_KT = `package com.iiserb.project_s

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class UpdateDownloadReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
    val downloadId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
    if (!UpdateDownloadHelper.matchesActiveDownload(context, downloadId)) return

    val pendingResult = goAsync()
    val appContext = context.applicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        UpdateDownloadHelper.verifyAndPromoteIfComplete(appContext, downloadId)
      } catch (_: Exception) {
      } finally {
        pendingResult.finish()
      }
    }
  }
}
`;

const PACKAGE_REPLACED_RECEIVER_KT = `package com.iiserb.project_s

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Automatically purges cached update APK files and clears stale install notifications
 * immediately when Android finishes installing/upgrading this app package, even before
 * the user re-opens the app.
 */
class UpdatePackageReplacedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != Intent.ACTION_MY_PACKAGE_REPLACED) return

    val pendingResult = goAsync()
    val appContext = context.applicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        UpdateDownloadHelper.pruneInstalledUpdates(appContext)
      } catch (_: Exception) {
      } finally {
        pendingResult.finish()
      }
    }
  }
}
`;

const MODULE_KT = `package com.iiserb.project_s

import android.app.Activity
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class UpdateDownloaderModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  @Volatile
  private var pendingNotificationInstallVersion: String? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName(): String = "UpdateDownloader"

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    // Unused
  }

  override fun onNewIntent(intent: Intent) {
    val version = extractInstallVersionFromIntent(intent) ?: return
    intent.removeExtra("project_s_update_action")
    intent.removeExtra("project_s_update_version")
    pendingNotificationInstallVersion = version
    try {
      if (reactApplicationContext.hasActiveReactInstance()) {
        val params = Arguments.createMap().apply {
          putString("version", version)
        }
        reactApplicationContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("UpdateDownloaderInstallRequested", params)
      }
    } catch (_: Exception) {
    }
  }

  private fun extractInstallVersionFromIntent(intent: Intent?): String? {
    if (intent == null) return null
    val action = intent.getStringExtra("project_s_update_action") ?: return null
    if (action != "INSTALL_UPDATE") return null
    val ver = UpdateDownloadHelper.cleanVersion(intent.getStringExtra("project_s_update_version") ?: "")
    return ver.takeIf { it.isNotEmpty() }
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for RN NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for RN NativeEventEmitter
  }

  @ReactMethod
  fun getSupportedAbis(promise: Promise) {
    try {
      val arr = Arguments.createArray()
      Build.SUPPORTED_ABIS?.forEach { abi ->
        arr.pushString(abi)
      }
      promise.resolve(arr)
    } catch (e: Exception) {
      promise.reject("UPDATE_ABIS_FAILED", e.message ?: "Failed reading supported ABIs.", e)
    }
  }

  @ReactMethod
  fun consumeLaunchInstallVersion(promise: Promise) {
    try {
      var version = pendingNotificationInstallVersion
      pendingNotificationInstallVersion = null

      if (version.isNullOrEmpty()) {
        val activityIntent = reactApplicationContext.currentActivity?.intent
        version = extractInstallVersionFromIntent(activityIntent)
        if (!version.isNullOrEmpty()) {
          activityIntent?.removeExtra("project_s_update_action")
          activityIntent?.removeExtra("project_s_update_version")
        }
      }

      promise.resolve(version)
    } catch (e: Exception) {
      promise.reject("UPDATE_CONSUME_INTENT_FAILED", e.message ?: "Failed reading launch intent.", e)
    }
  }

  @ReactMethod
  fun canRequestPackageInstalls(promise: Promise) {
    try {
      promise.resolve(UpdateDownloadHelper.canRequestPackageInstalls(reactApplicationContext))
    } catch (e: Exception) {
      promise.reject("UPDATE_INSTALL_PERM_CHECK_FAILED", e.message ?: "Failed checking install permission.", e)
    }
  }

  @ReactMethod
  fun openUnknownAppSourcesSettings(promise: Promise) {
    try {
      promise.resolve(UpdateDownloadHelper.openUnknownAppSourcesSettings(reactApplicationContext))
    } catch (e: Exception) {
      promise.reject("UPDATE_OPEN_SETTINGS_FAILED", e.message ?: "Failed opening unknown sources settings.", e)
    }
  }

  @ReactMethod
  fun installApk(version: String, expectedSha256: String?, promise: Promise) {
    val context = reactApplicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        val result = UpdateDownloadHelper.installVerifiedApk(context, version, expectedSha256)
        val map = Arguments.createMap().apply {
          putBoolean("launched", result["launched"] as? Boolean ?: false)
          putBoolean("needsInstallPermission", result["needsInstallPermission"] as? Boolean ?: false)
        }
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("UPDATE_INSTALL_FAILED", e.message ?: "Failed launching APK installer.", e)
      }
    }
  }

  @ReactMethod
  fun pruneInstalledUpdates(currentVersion: String?, promise: Promise) {
    val context = reactApplicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        val deleted = UpdateDownloadHelper.pruneInstalledUpdates(context, currentVersion)
        promise.resolve(deleted)
      } catch (e: Exception) {
        promise.reject("UPDATE_PRUNE_FAILED", e.message ?: "Failed pruning installed update APKs.", e)
      }
    }
  }

  @ReactMethod
  fun enqueueDownload(
    url: String,
    version: String,
    releaseName: String,
    expectedSize: Double,
    expectedSha256: String,
    promise: Promise
  ) {
    val context = reactApplicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        val result = UpdateDownloadHelper.enqueueDownload(
          context = context,
          url = url,
          version = version,
          releaseName = releaseName,
          expectedSize = if (expectedSize > 0) expectedSize.toLong() else 0L,
          expectedSha256 = expectedSha256
        )
        val map = Arguments.createMap().apply {
          putBoolean("alreadyCompleted", result["alreadyCompleted"] as? Boolean ?: false)
          putBoolean("attached", result["attached"] as? Boolean ?: false)
          putDouble("downloadId", ((result["downloadId"] as? Long) ?: -1L).toDouble())
          putString("finalPath", result["finalPath"] as? String ?: "")
          putBoolean("notificationPosted", result["notificationPosted"] as? Boolean ?: false)
        }
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("UPDATE_ENQUEUE_FAILED", e.message ?: "Failed to enqueue update download.", e)
      }
    }
  }

  @ReactMethod
  fun getDownloadState(version: String, promise: Promise) {
    val context = reactApplicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        val snap = UpdateDownloadHelper.getDownloadState(context, version)
        val map = Arguments.createMap().apply {
          putString("state", snap.state)
          putDouble("progress", snap.progress)
          putDouble("bytesDownloaded", snap.bytesDownloaded.toDouble())
          putDouble("totalBytes", snap.totalBytes.toDouble())
          putString("finalPath", snap.finalPath)
          putString("errorMessage", snap.errorMessage)
          putBoolean("notificationPosted", snap.notificationPosted)
          putString("version", snap.version)
        }
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("UPDATE_STATE_FAILED", e.message ?: "Failed querying update download state.", e)
      }
    }
  }

  @ReactMethod
  fun cancelAndClear(promise: Promise) {
    val context = reactApplicationContext
    UpdateDownloadHelper.EXECUTOR.execute {
      try {
        UpdateDownloadHelper.cancelAndClear(context)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("UPDATE_CLEAR_FAILED", e.message ?: "Failed clearing update download.", e)
      }
    }
  }
}
`;

const PACKAGE_KT = `package com.iiserb.project_s

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class UpdateDownloaderPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(UpdateDownloaderModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

/**
 * Configures native Android DownloadManager + BroadcastReceiver background updater
 * so APK downloads continue across minimize/app-kill, verify SHA-256 natively,
 * post an install notification upon completion, and automatically prune old APKs
 * upon MY_PACKAGE_REPLACED and Application startup.
 */
const withBackgroundUpdateDownloader = (config) => {
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    // Ensure DOWNLOAD_WITHOUT_NOTIFICATION is never accidentally required (we use VISIBILITY_VISIBLE)
    // Android 11+ (API 30+) package visibility for resolving the APK package installer intent
    manifest.queries = manifest.queries || [{}];
    const queriesBlock = manifest.queries[0] || (manifest.queries[0] = {});
    queriesBlock.intent = queriesBlock.intent || [];
    const hasApkInstallQuery = queriesBlock.intent.some(
      (item) =>
        item?.action?.some((a) => a?.$?.['android:name'] === 'android.intent.action.VIEW') &&
        item?.data?.some((d) => d?.$?.['android:mimeType'] === 'application/vnd.android.package-archive')
    );
    if (!hasApkInstallQuery) {
      queriesBlock.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        data: [{ $: { 'android:mimeType': 'application/vnd.android.package-archive' } }],
      });
    }

    const app = manifest.application?.[0];
    if (!app) return config;

    app.receiver = app.receiver || [];

    const hasDownloadReceiver = app.receiver.some(
      (r) => r?.$?.['android:name'] === DOWNLOAD_RECEIVER_NAME
    );
    if (!hasDownloadReceiver) {
      app.receiver.push({
        $: {
          'android:name': DOWNLOAD_RECEIVER_NAME,
          'android:enabled': 'true',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name': 'android.intent.action.DOWNLOAD_COMPLETE',
                },
              },
            ],
          },
        ],
      });
    }

    const hasPackageReplacedReceiver = app.receiver.some(
      (r) => r?.$?.['android:name'] === PACKAGE_REPLACED_RECEIVER_NAME
    );
    if (!hasPackageReplacedReceiver) {
      app.receiver.push({
        $: {
          'android:name': PACKAGE_REPLACED_RECEIVER_NAME,
          'android:enabled': 'true',
          'android:exported': 'false',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name': 'android.intent.action.MY_PACKAGE_REPLACED',
                },
              },
            ],
          },
        ],
      });
    }

    return config;
  });

  config = withMainApplication(config, (config) => {
    let contents = config.modResults.contents;
    if (!contents.includes(PACKAGE_REGISTER_MARKER)) {
      const anchor = '// add(MyReactNativePackage())';
      if (contents.includes(anchor)) {
        contents = contents.replace(anchor, `${anchor}\n          ${PACKAGE_REGISTER_MARKER}`);
      } else {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          `PackageList(this).packages.apply {\n          ${PACKAGE_REGISTER_MARKER}`
        );
      }
    }

    if (!contents.includes(STARTUP_PRUNE_MARKER)) {
      contents = contents.replace(
        'super.onCreate()',
        `super.onCreate()\n    ${STARTUP_PRUNE_MARKER}`
      );
    }

    config.modResults.contents = contents;
    return config;
  });

  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const packageDir = path.join(
        projectRoot,
        'android',
        'app',
        'src',
        'main',
        'java',
        'com',
        'iiserb',
        'project_s'
      );
      if (!fs.existsSync(packageDir)) {
        fs.mkdirSync(packageDir, { recursive: true });
      }

      fs.writeFileSync(path.join(packageDir, 'UpdateDownloadHelper.kt'), HELPER_KT);
      fs.writeFileSync(path.join(packageDir, 'UpdateDownloadReceiver.kt'), RECEIVER_KT);
      fs.writeFileSync(path.join(packageDir, 'UpdatePackageReplacedReceiver.kt'), PACKAGE_REPLACED_RECEIVER_KT);
      fs.writeFileSync(path.join(packageDir, 'UpdateDownloaderModule.kt'), MODULE_KT);
      fs.writeFileSync(path.join(packageDir, 'UpdateDownloaderPackage.kt'), PACKAGE_KT);

      const proguardPath = path.join(projectRoot, 'android', 'app', 'proguard-rules.pro');
      if (fs.existsSync(proguardPath)) {
        const current = fs.readFileSync(proguardPath, 'utf8');
        if (!current.includes(PROGUARD_MARKER)) {
          fs.writeFileSync(proguardPath, `${current.trimEnd()}\n${PROGUARD_RULES}`);
        }
      }

      return config;
    },
  ]);

  return config;
};

module.exports = withBackgroundUpdateDownloader;
