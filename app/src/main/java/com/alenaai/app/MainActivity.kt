package com.alenaai.app

import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var pendingAuthUri: String? = null

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingAuthUri = intent?.dataString
        window.statusBarColor = Color.rgb(35, 18, 48)
        window.navigationBarColor = Color.rgb(20, 12, 32)
        webView = WebView(this)
        webView.setBackgroundColor(Color.rgb(28, 16, 40))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        }
        webView.addJavascriptInterface(UpdateBridge(), "AlenaUpdates")
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val callback = pendingAuthUri ?: return
                pendingAuthUri = null
                webView.evaluateJavascript("window.handleAlenaAuthCallback && window.handleAlenaAuthCallback(${JSONObject.quote(callback)})", null)
            }
        }
        webView.webChromeClient = WebChromeClient()
        setContentView(webView)
        val page = assets.open("index.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
        webView.loadDataWithBaseURL("https://appassets.androidplatform.net/", page, "text/html", "UTF-8", null)
    }

    override fun onNewIntent(intent: android.content.Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        val callback = intent?.dataString ?: return
        if (::webView.isInitialized) {
            webView.evaluateJavascript("window.handleAlenaAuthCallback && window.handleAlenaAuthCallback(${JSONObject.quote(callback)})", null)
        } else {
            pendingAuthUri = callback
        }
    }

    private fun report(message: String) {
        runOnUiThread {
            webView.evaluateJavascript("window.onAlenaUpdateStatus && window.onAlenaUpdateStatus(${JSONObject.quote(message)})", null)
        }
    }

    inner class UpdateBridge {
        @JavascriptInterface
        fun check() {
            Thread {
                try {
                    val connection = URL("https://api.github.com/repos/nnsnannwn-droid/Alena-AI/releases/latest").openConnection() as HttpURLConnection
                    connection.setRequestProperty("Accept", "application/vnd.github+json")
                    connection.setRequestProperty("User-Agent", "AlenaAI-Android")
                    connection.connectTimeout = 15000
                    connection.readTimeout = 15000
                    val release = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                    connection.disconnect()
                    val version = release.optString("tag_name").removePrefix("Обновления-v").removePrefix("v")
                    val current = packageManager.getPackageInfo(packageName, 0).versionName ?: "0"
                    if (compareVersions(version, current) <= 0) {
                        report("У тебя уже последняя версия Alëna AI ($current).")
                        return@Thread
                    }
                    val assets = release.optJSONArray("assets") ?: throw IllegalStateException("В релизе пока нет APK.")
                    var apkUrl: String? = null
                    for (i in 0 until assets.length()) {
                        val asset = assets.getJSONObject(i)
                        if (asset.optString("name") == "AlenaAI.apk") apkUrl = asset.optString("browser_download_url")
                    }
                    val url = apkUrl ?: throw IllegalStateException("В релизе не найден AlenaAI.apk.")
                    val request = DownloadManager.Request(Uri.parse(url))
                        .setTitle("Alëna AI $version")
                        .setDescription("Загрузка обновления. После завершения нажми на уведомление.")
                        .setMimeType("application/vnd.android.package-archive")
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setAllowedOverMetered(true)
                        .setAllowedOverRoaming(false)
                    (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
                    report("Найдена версия $version. APK загружается. После загрузки нажми на системное уведомление, чтобы установить обновление.")
                } catch (e: Exception) {
                    report("Не удалось проверить обновления: ${e.message ?: "ошибка сети"}.")
                }
            }.start()
        }

        private fun compareVersions(a: String, b: String): Int {
            val aa = a.split(".").map { it.toIntOrNull() ?: 0 }
            val bb = b.split(".").map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(aa.size, bb.size)) {
                val x = aa.getOrElse(i) { 0 }; val y = bb.getOrElse(i) { 0 }
                if (x != y) return x.compareTo(y)
            }
            return 0
        }
    }

    private fun showExitConfirmation() {
        AlertDialog.Builder(this)
            .setMessage("Вы уверены что хотите выйти?")
            .setNegativeButton("Отмена", null)
            .setPositiveButton("Выйти") { _, _ -> finish() }
            .show()
    }

    @Deprecated("Deprecated in Android API")
    override fun onBackPressed() {
        if (!::webView.isInitialized) {
            showExitConfirmation()
            return
        }
        webView.evaluateJavascript(
            "window.handleAlenaBack ? window.handleAlenaBack() : 'exit'"
        ) { result ->
            if (result == "\"exit\"" || result == "null") {
                showExitConfirmation()
            }
        }
    }
}
