package app.mg4dash.design

import android.content.Context
import app.mg4dash.system.Log
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.FileNotFoundException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue

/**
 * Serves the launcher's design (the web page in design/, packed in the assets) to the browser engine of [DesignHome],
 * on this device only. Every address starts with a secret made at each start: another app on the head unit cannot read
 * the car's state here nor send it a command. The port is fixed, because the page keeps its own choices per address.
 */
class DesignServer(private val context: Context, private val onCommand: (JSONObject) -> Unit, private val art: (String) -> ByteArray?) {
    private val token = ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    private val socket: ServerSocket = open()
    private val pool = Executors.newCachedThreadPool { r -> Thread(r, "design-http").apply { isDaemon = true } }
    private val listeners = CopyOnWriteArrayList<LinkedBlockingQueue<String>>()
    @Volatile private var lastState: String? = null
    @Volatile private var closed = false

    val url: String get() = "http://localhost:${socket.localPort}/$token/index.html"

    private fun open(): ServerSocket {
        val here = InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1))
        for (port in PORTS) try {
            return ServerSocket().apply { reuseAddress = true; bind(java.net.InetSocketAddress(here, port), 50) }
        } catch (_: java.io.IOException) {}
        return ServerSocket(0, 50, here)
    }

    fun start() {
        pool.execute {
            while (!closed) try {
                val s = socket.accept()
                pool.execute { try { s.use { serve(it) } } catch (_: java.io.IOException) {} catch (e: Exception) { Log.w(TAG, "request: $e") } }
            } catch (e: java.io.IOException) { if (!closed) Log.w(TAG, "accept: ${e.message}") }
        }
    }

    fun stop() {
        closed = true
        try { socket.close() } catch (_: java.io.IOException) {}
        listeners.forEach { it.offer(END) }
        pool.shutdown()
    }

    /** Tells the page. The state is told again to a page that connects later. */
    fun tell(event: String, data: String) {
        val text = "event: $event\ndata: $data\n\n"
        if (event == "state") lastState = text
        listeners.forEach { it.offer(text) }
    }

    private fun serve(s: Socket) {
        s.tcpNoDelay = true
        val input = BufferedInputStream(s.getInputStream()); val out = s.getOutputStream()
        while (!closed) {
            val first = line(input) ?: return
            val parts = first.split(' ')
            if (parts.size < 3) return
            val headers = HashMap<String, String>()
            while (true) {
                val l = line(input) ?: return
                if (l.isEmpty()) break
                val at = l.indexOf(':'); if (at > 0) headers[l.substring(0, at).trim().lowercase()] = l.substring(at + 1).trim()
            }
            val length = (headers["content-length"]?.toIntOrNull() ?: 0)
            if (length !in 0..MAX_BODY) return
            val body = ByteArray(length); var got = 0
            while (got < length) { val n = input.read(body, got, length - got); if (n < 0) return; got += n }
            val path = java.net.URLDecoder.decode(parts[1].substringBefore('?').replace("+", "%2B"), "UTF-8")
            if (!path.startsWith("/$token/") || ".." in path) { answer(out, 403, "text/plain", "forbidden".toByteArray()); continue }
            val name = path.removePrefix("/$token/")
            when {
                name == "car/events" -> { events(out); return }
                name == "car/do" && parts[0] == "POST" -> {
                    try { onCommand(JSONObject(String(body, Charsets.UTF_8))) } catch (e: Exception) { Log.w(TAG, "command: $e") }
                    answer(out, 200, "text/plain", ByteArray(0))
                }
                name.startsWith("car/art/") -> art(name.removePrefix("car/art/"))?.let { answer(out, 200, "image/jpeg", it) } ?: answer(out, 404, "text/plain", ByteArray(0))
                name == "media/list.json" -> answer(out, 200, "application/json",
                    org.json.JSONArray(context.assets.list("$ROOT/media").orEmpty().filter { it.endsWith(".mp4") || it.endsWith(".webp") }).toString().toByteArray())
                name == "index.html" -> answer(out, 200, "text/html; charset=utf-8", page())
                else -> asset(out, name, headers["range"])
            }
        }
    }

    /** The page as designed, marked as being in the car; the form around the preview goes with its style sheet. */
    private fun page(): ByteArray = context.assets.open("$ROOT/index.html").use { it.readBytes() }.toString(Charsets.UTF_8)
        .replaceFirst("<html ", if (app.mg4dash.BuildConfig.NATIVE_APPS_PILOT) "<html data-app data-native-apps " else "<html data-app ")
        .replace("<link rel=\"stylesheet\" href=\"shell.css\">", "").toByteArray()

    private fun events(out: OutputStream) {
        val mine = LinkedBlockingQueue<String>()
        lastState?.let { mine.offer(it) }
        listeners += mine
        try {
            out.write("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray()); out.flush()
            while (!closed) {
                val text = mine.poll(15, java.util.concurrent.TimeUnit.SECONDS) ?: ": \n\n"
                if (text === END) return
                out.write(text.toByteArray()); out.flush()
            }
        } finally { listeners -= mine }
    }

    /** A file of the package, whole or the part the video decoder asks for. */
    private fun asset(out: OutputStream, name: String, range: String?) {
        val type = TYPES[name.substringAfterLast('.')] ?: "application/octet-stream"
        val fd = try { context.assets.openFd("$ROOT/$name") } catch (_: FileNotFoundException) { null }
        if (fd == null) {
            val bytes = try { context.assets.open("$ROOT/$name").use { it.readBytes() } } catch (_: java.io.IOException) { return answer(out, 404, "text/plain", ByteArray(0)) }
            return answer(out, 200, type, bytes)
        }
        fd.use {
            val size = fd.length
            val part = part(range, size)
            val from = part?.first ?: 0L; val to = part?.last ?: (size - 1)
            val more = if (part != null) "Content-Range: bytes $from-$to/$size\r\n" else ""
            out.write(("HTTP/1.1 ${if (part != null) "206 Partial Content" else "200 OK"}\r\nContent-Type: $type\r\nContent-Length: ${to - from + 1}\r\n" +
                "Accept-Ranges: bytes\r\nCache-Control: no-store\r\n$more\r\n").toByteArray())
            fd.createInputStream().use { input ->
                skip(input, from)
                val buffer = ByteArray(64 * 1024); var left = to - from + 1
                while (left > 0) { val n = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt()); if (n < 0) break; out.write(buffer, 0, n); left -= n }
            }
            out.flush()
        }
    }

    private fun skip(input: InputStream, n: Long) {
        var left = n
        while (left > 0) { val k = input.skip(left); if (k > 0) left -= k else if (input.read() >= 0) left-- else return }
    }

    private fun answer(out: OutputStream, code: Int, type: String, bytes: ByteArray) {
        out.write("HTTP/1.1 $code ${if (code == 200) "OK" else "Error"}\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\n\r\n".toByteArray())
        out.write(bytes); out.flush()
    }

    private fun line(input: InputStream): String? {
        val b = StringBuilder()
        while (true) { val c = input.read(); if (c < 0) return null; if (c == '\n'.code) return b.toString().trimEnd('\r'); b.append(c.toChar()); if (b.length > 8192) return null }
    }

    companion object {
        private const val TAG = "Design"
        const val ROOT = "design"
        private val PORTS = 18792..18796
        private const val MAX_BODY = 200_000
        private const val END = "end"
        private val TYPES = mapOf("html" to "text/html; charset=utf-8", "js" to "text/javascript", "css" to "text/css", "json" to "application/json",
            "png" to "image/png", "webp" to "image/webp", "svg" to "image/svg+xml", "woff2" to "font/woff2", "ttf" to "font/ttf", "mp4" to "video/mp4")

        /** The bytes a "Range: bytes=a-b" asks of [size]; null: no range, or one that cannot be served. */
        internal fun part(range: String?, size: Long): LongRange? {
            val m = Regex("bytes=(\\d*)-(\\d*)").matchEntire(range ?: return null) ?: return null
            val a = m.groupValues[1].toLongOrNull(); val b = m.groupValues[2].toLongOrNull()
            val r = when { a != null -> a..minOf(b ?: (size - 1), size - 1); b != null -> maxOf(0, size - b)..(size - 1); else -> return null }
            return r.takeIf { !it.isEmpty() && it.first < size }
        }
    }
}
