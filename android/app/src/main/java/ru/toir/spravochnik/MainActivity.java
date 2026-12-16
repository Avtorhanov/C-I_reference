package ru.toir.spravochnik;

/*
 * ТОиР-справочник для Android: тот же index.html и js/ в WebView, плюс доступ к файлам и папкам телефона
 * без копирования (Storage Access Framework).
 *
 * - Страница открывается с https://appassets.androidplatform.net/ — безопасный адрес: работают IndexedDB, WebAssembly,
 *   потоки. Все запросы к этому адресу отдаются из assets/www (кладёт tools/apk-www.sh). pdf.js с cdnjs — из assets/pdfjs.
 * - /saf?u=<content-uri> — содержимое файла с телефона прямо с места: справочник читает его через fetch, копии нет.
 * - window.ToirAndroid — мост для страницы: выбрать файлы или папку (доступ остаётся после перезапуска), список файлов
 *   папки, сведения о файле, сохранить текст в файл, отправить файл через меню телефона (shareText), скачать файл
 *   по ссылке без ограничений браузера (download), файл, открытый в справочнике из другого приложения (incoming).
 *   Ответы приходят в window.ToirNative._done(id, json); о новом входящем файле — window.ToirNative._incoming().
 * - «Открыть с помощью» и «Поделиться» для .json: пакет обмена справочника (.toir.json) открывается и вливается.
 * - <input type=file>: выбор файла и снимок камерой (FileProvider, временная папка).
 * - «Назад» телефона — шаг назад в истории страницы (закрывает верхний экран справочника).
 * Файл: android/app/src/main/java/ru/toir/spravochnik/MainActivity.java
 */

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.webkit.JavascriptInterface;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";
    static final String PDFJS = "/ajax/libs/pdf.js/3.11.174/";

    static final int RC_FILES = 11, RC_FOLDER = 12, RC_SAVE = 13, RC_CHOOSER = 14, RC_CAMERA = 15;

    WebView web;
    String pendingCb = null;          // id ожидающего ответа страницы (выбор файлов, папки, сохранение)
    String pendingText = null;        // текст, который сохраняется в выбранный файл
    ValueCallback<Uri[]> chooserCb = null;
    Uri cameraUri = null;
    String incomingUri = null;        // файл из другого приложения, ждёт, пока страница его заберёт

    static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css"); MIME.put("json", "application/json"); MIME.put("webmanifest", "application/manifest+json");
        MIME.put("wasm", "application/wasm"); MIME.put("png", "image/png"); MIME.put("svg", "image/svg+xml");
        MIME.put("jpg", "image/jpeg"); MIME.put("txt", "text/plain"); MIME.put("md", "text/plain");
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF07101B);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setTextZoom(100);   // масштаб справочник меняет сам; системный крупный шрифт не ломает вёрстку

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return handle(req.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* нечем открыть */ }
                return true;
            }
        });
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(), "ToirAndroid");
        // service worker справочник в APK не регистрирует; если он всё же появится — его запросы идут тем же путём
        try {
            ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest req) { return handle(req.getUrl()); }
            });
        } catch (Throwable t) { /* старый WebView */ }

        if (state != null) web.restoreState(state);
        if (web.getUrl() == null) web.loadUrl(START);
        takeIncoming(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (takeIncoming(intent) && web != null)
            web.evaluateJavascript("window.ToirNative&&window.ToirNative._incoming&&window.ToirNative._incoming()", null);
    }

    // «Открыть с помощью» (VIEW) или «Поделиться» (SEND) — запомнить ссылку на файл
    @SuppressWarnings("deprecation")
    boolean takeIncoming(Intent i) {
        if (i == null) return false;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) { Object x = i.getParcelableExtra(Intent.EXTRA_STREAM); if (x instanceof Uri) u = (Uri) x; }
        if (u == null) return false;
        incomingUri = u.toString();
        return true;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /* ---------- запросы страницы ---------- */

    WebResourceResponse handle(Uri u) {
        String host = u.getHost(), path = u.getPath() == null ? "/" : u.getPath();
        if ("cdnjs.cloudflare.com".equals(host) && path.startsWith(PDFJS)) return asset("pdfjs/" + u.getLastPathSegment());
        if (!HOST.equals(host)) return null;                 // остальное (шрифты) — сеть, если она есть
        if (path.equals("/saf")) return saf(u.getQueryParameter("u"));
        if (path.equals("/")) path = "/index.html";
        if (path.startsWith("/pdfjs/")) return asset(path.substring(1));
        return asset("www" + path);
    }

    static String mimeOf(String path) {
        int i = path.lastIndexOf('.');
        String m = i < 0 ? null : MIME.get(path.substring(i + 1).toLowerCase());
        return m == null ? "application/octet-stream" : m;
    }

    static Map<String, String> headers() {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-cache");
        return h;
    }

    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers(), new ByteArrayInputStream(new byte[0]));
    }

    WebResourceResponse asset(String path) {
        try {
            InputStream in = getAssets().open(path);
            String mime = mimeOf(path);
            String enc = mime.startsWith("text/") || mime.endsWith("json") ? "utf-8" : null;
            return new WebResourceResponse(mime, enc, 200, "OK", headers(), in);
        } catch (IOException e) {
            return notFound();
        }
    }

    // файл с телефона — прямо с места, по ссылке, к которой у приложения есть постоянный доступ
    WebResourceResponse saf(String uri) {
        if (uri == null) return notFound();
        try {
            Uri u = Uri.parse(uri);
            ContentResolver cr = getContentResolver();
            InputStream in = cr.openInputStream(u);
            if (in == null) return notFound();
            String mime = cr.getType(u);
            return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, null, 200, "OK", headers(), in);
        } catch (Exception e) {
            return notFound();
        }
    }

    /* ---------- мост для страницы ---------- */

    void done(String cb, String json) {
        if (cb == null) return;
        final String js = "window.ToirNative&&window.ToirNative._done(" + JSONObject.quote(cb) + "," + (json == null ? "null" : json) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    JSONObject info(Uri u) {
        try (Cursor c = getContentResolver().query(u, null, null, null, null)) {
            if (c == null || !c.moveToFirst()) return null;
            JSONObject o = new JSONObject();
            o.put("uri", u.toString());
            int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), z = c.getColumnIndex(OpenableColumns.SIZE);
            int m = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
            o.put("name", n >= 0 && !c.isNull(n) ? c.getString(n) : u.getLastPathSegment());
            o.put("size", z >= 0 && !c.isNull(z) ? c.getLong(z) : 0);
            o.put("modified", m >= 0 && !c.isNull(m) ? c.getLong(m) : 0);
            String mime = getContentResolver().getType(u);
            o.put("mime", mime == null ? "" : mime);
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    String treeName(Uri tree) {
        try {
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            try (Cursor c = getContentResolver().query(doc, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst()) return c.getString(0);
            }
        } catch (Exception e) { /* имя неизвестно */ }
        String id = tree.getLastPathSegment();
        return id == null ? "Папка" : id.substring(id.lastIndexOf(':') + 1);
    }

    // все файлы папки и вложенных папок (до 8 уровней): ссылка, имя, размер, тип, дата, путь внутри папки
    void walk(Uri tree, String docId, String path, int depth, JSONArray out) throws Exception {
        if (depth > 8 || out.length() > 5000) return;
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        List<String[]> dirs = new ArrayList<>();
        try (Cursor c = getContentResolver().query(kids, cols, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String id = c.getString(0), name = c.getString(1), mime = c.getString(2);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) { dirs.add(new String[]{id, name}); continue; }
                JSONObject o = new JSONObject();
                o.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                o.put("name", name);
                o.put("mime", mime == null ? "" : mime);
                o.put("size", c.isNull(3) ? 0 : c.getLong(3));
                o.put("modified", c.isNull(4) ? 0 : c.getLong(4));
                o.put("path", path);
                o.put("folder", tree.toString());
                out.put(o);
            }
        }
        for (String[] d : dirs) walk(tree, d[0], path.isEmpty() ? d[1] : path + "/" + d[1], depth + 1, out);
    }

    class Bridge {
        @JavascriptInterface
        public String version() { return "1"; }

        @JavascriptInterface
        public void pickFiles(String cb, boolean multiple) {
            runOnUiThread(() -> {
                pendingCb = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "text/plain", "text/markdown", "image/*"});
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try { startActivityForResult(i, RC_FILES); } catch (ActivityNotFoundException e) { done(cb, null); }
            });
        }

        @JavascriptInterface
        public void pickFolder(String cb) {
            runOnUiThread(() -> {
                pendingCb = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try { startActivityForResult(i, RC_FOLDER); } catch (ActivityNotFoundException e) { done(cb, null); }
            });
        }

        @JavascriptInterface
        public String listFolder(String tree) {
            JSONArray out = new JSONArray();
            try {
                Uri t = Uri.parse(tree);
                walk(t, DocumentsContract.getTreeDocumentId(t), "", 0, out);
            } catch (Exception e) {
                return "null";        // доступа нет или папку удалили
            }
            return out.toString();
        }

        @JavascriptInterface
        public String fileInfo(String uri) {
            JSONObject o = info(Uri.parse(uri));
            return o == null ? "null" : o.toString();
        }

        @JavascriptInterface
        public String folders() {
            JSONArray out = new JSONArray();
            for (UriPermission p : getContentResolver().getPersistedUriPermissions()) {
                if (!p.isReadPermission()) continue;
                Uri u = p.getUri();
                if (!DocumentsContract.isTreeUri(u)) continue;
                try { out.put(new JSONObject().put("uri", u.toString()).put("name", treeName(u))); } catch (Exception e) { /* пропуск */ }
            }
            return out.toString();
        }

        @JavascriptInterface
        public void releaseFolder(String uri) {
            try { getContentResolver().releasePersistableUriPermission(Uri.parse(uri), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { /* уже нет */ }
        }

        @JavascriptInterface
        public String incoming() { String u = incomingUri; incomingUri = null; return u == null ? "" : u; }

        // отправить текст файлом через меню «Поделиться»: Telegram, Nearby Share, почта, другой телефон
        @JavascriptInterface
        public void shareText(String cb, String name, String text) {
            runOnUiThread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("нет папки");
                    File f = new File(dir, name.replaceAll("[\\/:*?\"<>|]", "_"));
                    try (OutputStream out = new FileOutputStream(f)) { out.write(text.getBytes(StandardCharsets.UTF_8)); }
                    Uri u = FileProvider.getUriForFile(MainActivity.this, "ru.toir.spravochnik.files", f);
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("application/json");
                    i.putExtra(Intent.EXTRA_STREAM, u);
                    i.putExtra(Intent.EXTRA_SUBJECT, name);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Отправить"));
                    done(cb, "true");
                } catch (Exception e) {
                    done(cb, "false");
                }
            });
        }

        // скачать файл по ссылке во временную папку; страница читает его по /saf?u=… и добавляет в справочник
        @JavascriptInterface
        public void download(String cb, String url) {
            new Thread(() -> {
                HttpURLConnection c = null;
                try {
                    URL u = new URL(url);
                    for (int hop = 0; hop < 6; hop++) {
                        c = (HttpURLConnection) u.openConnection();
                        c.setInstanceFollowRedirects(false);
                        c.setConnectTimeout(15000); c.setReadTimeout(60000);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) ToirSpravochnik");
                        int code = c.getResponseCode();
                        if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) { u = new URL(u, c.getHeaderField("Location")); c.disconnect(); continue; }
                        if (code != 200) throw new IOException("сервер ответил " + code);
                        break;
                    }
                    String name = null, cd = c.getHeaderField("Content-Disposition");
                    if (cd != null) {
                        java.util.regex.Matcher m = java.util.regex.Pattern.compile("filename\\*=(?:UTF-8'')?([^;]+)|filename=\"?([^\";]+)").matcher(cd);
                        if (m.find()) name = URLDecoder.decode(m.group(1) != null ? m.group(1) : m.group(2), "UTF-8");
                    }
                    if (name == null || name.trim().isEmpty()) { String seg = Uri.parse(u.toString()).getLastPathSegment(); name = seg == null || seg.isEmpty() ? "файл" : seg; }
                    name = name.replaceAll("[\\/:*?\"<>|]", "_");
                    File dir = new File(getCacheDir(), "dl");
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("нет папки");
                    File f = new File(dir, name);
                    long size = 0;
                    try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                        byte[] b = new byte[65536]; int n;
                        while ((n = in.read(b)) > 0) { out.write(b, 0, n); size += n; if (size > 400L * 1024 * 1024) throw new IOException("файл больше 400 МБ"); }
                    }
                    String mime = c.getContentType();
                    Uri fu = FileProvider.getUriForFile(MainActivity.this, "ru.toir.spravochnik.files", f);
                    done(cb, new JSONObject().put("uri", fu.toString()).put("name", name).put("size", size).put("mime", mime == null ? "" : mime).toString());
                } catch (Exception e) {
                    try { done(cb, new JSONObject().put("error", String.valueOf(e.getMessage())).toString()); } catch (Exception x) { done(cb, null); }
                } finally {
                    if (c != null) c.disconnect();
                }
            }).start();
        }

        @JavascriptInterface
        public void saveText(String cb, String name, String text) {
            runOnUiThread(() -> {
                pendingCb = cb; pendingText = text;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, RC_SAVE); } catch (ActivityNotFoundException e) { pendingText = null; done(cb, "false"); }
            });
        }
    }

    /* ---------- выбор файла и камера для <input type=file> ---------- */

    class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (chooserCb != null) chooserCb.onReceiveValue(null);
            chooserCb = cb;
            if (params.isCaptureEnabled()) {
                try {
                    File dir = new File(getCacheDir(), "camera");
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("нет папки");
                    File f = new File(dir, "camera-" + System.currentTimeMillis() + ".jpg");
                    cameraUri = FileProvider.getUriForFile(MainActivity.this, "ru.toir.spravochnik.files", f);
                    Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, RC_CAMERA);
                    return true;
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Камера не открылась — выберите фото из галереи", Toast.LENGTH_LONG).show();
                }
            }
            try {
                Intent i = params.createIntent();
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(i, RC_CHOOSER);
            } catch (ActivityNotFoundException e) {
                chooserCb = null;
                return false;
            }
            return true;
        }
    }

    static List<Uri> uris(Intent data) {
        List<Uri> out = new ArrayList<>();
        if (data == null) return out;
        ClipData cd = data.getClipData();
        if (cd != null) for (int i = 0; i < cd.getItemCount(); i++) { Uri u = cd.getItemAt(i).getUri(); if (u != null) out.add(u); }
        else if (data.getData() != null) out.add(data.getData());
        return out;
    }

    @Override
    protected void onActivityResult(int rc, int res, Intent data) {
        super.onActivityResult(rc, res, data);
        boolean ok = res == RESULT_OK;
        String cb = pendingCb;
        if (rc == RC_FILES) {
            pendingCb = null;
            if (!ok) { done(cb, null); return; }
            JSONArray arr = new JSONArray();
            for (Uri u : uris(data)) {
                try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException e) { /* только на время работы */ }
                JSONObject o = info(u);
                if (o != null) arr.put(o);
            }
            done(cb, arr.toString());
        } else if (rc == RC_FOLDER) {
            pendingCb = null;
            Uri t = ok && data != null ? data.getData() : null;
            if (t == null) { done(cb, null); return; }
            try {
                getContentResolver().takePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                done(cb, new JSONObject().put("uri", t.toString()).put("name", treeName(t)).toString());
            } catch (Exception e) {
                done(cb, null);
            }
        } else if (rc == RC_SAVE) {
            pendingCb = null;
            String text = pendingText; pendingText = null;
            Uri u = ok && data != null ? data.getData() : null;
            if (u == null || text == null) { done(cb, "false"); return; }
            try (OutputStream out = getContentResolver().openOutputStream(u)) {
                if (out == null) throw new IOException("нет файла");
                out.write(text.getBytes(StandardCharsets.UTF_8));
                done(cb, "true");
            } catch (Exception e) {
                done(cb, "false");
            }
        } else if (rc == RC_CHOOSER || rc == RC_CAMERA) {
            ValueCallback<Uri[]> c = chooserCb; chooserCb = null;
            if (c == null) return;
            if (!ok) { c.onReceiveValue(null); return; }
            if (rc == RC_CAMERA) { c.onReceiveValue(cameraUri == null ? null : new Uri[]{cameraUri}); return; }
            List<Uri> l = uris(data);
            c.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0]));
        }
    }
}
