package app.mg4dash.design

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.os.Environment
import android.os.PowerManager
import app.mg4dash.media.MediaHub
import app.mg4dash.system.Log
import org.json.JSONArray
import java.io.File

/**
 * The music files in the head unit's own storage, played by MG4Dash itself. One player for the process: the home screen
 * is rebuilt on a theme change and the music goes on. Every call is on the main thread, only [scan] is not.
 */
object LocalMusic {
    private const val TAG = "LocalMusic"
    private val FOLDERS = listOf("SAIC/Music", "SAIC/Musics")
    private val TYPES = setOf("mp3", "m4a", "aac", "flac", "wav", "ogg", "opus", "mid", "amr", "wma")
    private const val MAX_TRACKS = 500

    class Track(val file: File, val title: String, val artist: String, val durationMs: Long)
    class Snapshot(val now: MediaHub.NowPlaying, val tracks: JSONArray, val index: Int)

    /** Chosen as the source on the page. */
    var selected = false
        private set
    private var app: Context? = null
    private var tracks = emptyList<Track>()
    private var list = JSONArray()
    private var index = 0
    private var player: MediaPlayer? = null
    private var prepared = false
    /** The driver wants it to play; a short loss of the audio focus does not change this. */
    private var wanted = false
    private var ducked = false
    private var scanned = false
    private var failures = 0
    private var artOf = -1
    private var art: android.graphics.Bitmap? = null
    private var say: (String) -> Unit = {}
    private var focus: AudioFocusRequest? = null
    private var focused = false

    private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()

    private fun audio() = app?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

    /** Choosing this source stops what plays now; the audio focus tells the other players. */
    fun select(activity: Activity, tell: (String) -> Unit) {
        app = activity.applicationContext
        say = tell
        if (activity.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE), 41)
        }
        if (!selected && MediaHub.now.value.playing) MediaHub.playPause()
        selected = true
        scanned = false
    }

    fun scan(): List<Track> {
        val root = Environment.getExternalStorageDirectory()
        val files = FOLDERS.flatMap { folder ->
            File(root, folder).walkTopDown().maxDepth(6).filter { it.isFile && it.extension.lowercase() in TYPES }.toList()
        }.distinctBy { it.canonicalPath.lowercase() }.sortedBy { it.name.lowercase() }.take(MAX_TRACKS)
        val meta = MediaMetadataRetriever()
        return try {
            files.map { file ->
                var title: String? = null; var artist: String? = null; var duration = 0L
                try {
                    meta.setDataSource(file.path)
                    title = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)
                    artist = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)
                    duration = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                } catch (e: Exception) { Log.w(TAG, "tags of ${file.name}: $e") }
                Track(file, title?.takeIf { it.isNotBlank() } ?: file.nameWithoutExtension, artist.orEmpty(), duration)
            }
        } finally { meta.release() }
    }

    fun setTracks(found: List<Track>) {
        if (!selected) return
        scanned = true
        val playing = tracks.getOrNull(index)?.file
        tracks = found
        list = JSONArray(found.map {
            val id = java.util.UUID.nameUUIDFromBytes(it.file.absolutePath.toByteArray(Charsets.UTF_8)).toString()
            JSONArray().put(it.title).put(it.artist).put(it.durationMs / 1000).put(id)
        })
        artOf = -1
        val same = found.indexOfFirst { it.file == playing }
        if (same >= 0 && player != null) index = same else { release(); index = 0 }
        if (found.isEmpty()) say("SAIC/Music klasöründe ses dosyası yok")
    }

    fun pick(i: Int) {
        if (i !in tracks.indices) return
        index = i; wanted = true
        load()
    }

    fun play(want: Boolean) {
        wanted = want
        val p = player
        when {
            !want -> if (p != null && prepared && p.isPlaying) p.pause()
            p == null -> load()
            prepared && takeFocus() -> p.start()
        }
    }

    fun skip(step: Int) {
        if (tracks.isEmpty()) return
        // Back after a few seconds starts the same song again, as players do
        val p = player
        if (step < 0 && p != null && prepared && p.currentPosition > 3_000) { p.seekTo(0); return }
        index = Math.floorMod(index + step, tracks.size)
        if (wanted) load() else release()
    }

    fun seek(part: Double) {
        val p = player ?: return
        if (prepared && p.duration > 0) p.seekTo((p.duration * part.coerceIn(0.0, 1.0)).toInt())
    }

    private fun load() {
        release()
        val track = tracks.getOrNull(index) ?: return
        val context = app ?: return
        val p = MediaPlayer()
        player = p
        try {
            p.setAudioAttributes(attributes)
            p.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK)
            p.setOnPreparedListener { prepared = true; failures = 0; if (wanted && takeFocus()) it.start() }
            p.setOnCompletionListener { skip(1) }
            p.setOnErrorListener { _, what, extra -> broken(track, "error $what/$extra"); true }
            p.setDataSource(track.file.path)
            p.prepareAsync()
        } catch (e: Exception) { broken(track, e.toString()) }
    }

    /** A file the car cannot play is skipped, but not forever when none of them can be played. */
    private fun broken(track: Track, why: String) {
        Log.w(TAG, "${track.file.name}: $why")
        release()
        say("${track.title} çalınamadı")
        if (++failures < minOf(tracks.size, 3) && wanted) { index = Math.floorMod(index + 1, tracks.size); load() } else wanted = false
    }

    private fun takeFocus(): Boolean {
        if (focused) return true
        val manager = audio() ?: return false
        val request = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes)
            .setOnAudioFocusChangeListener(::focusChanged).build().also { focus = it }
        focused = manager.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        return focused
    }

    private fun focusChanged(change: Int) {
        val p = player?.takeIf { prepared }
        when (change) {
            // Another source was started: this one is no longer the car's source
            AudioManager.AUDIOFOCUS_LOSS -> close()
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> { focused = false; if (p?.isPlaying == true) p.pause() }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> { ducked = true; p?.setVolume(0.25f, 0.25f) }
            AudioManager.AUDIOFOCUS_GAIN -> {
                focused = true
                if (ducked) { ducked = false; p?.setVolume(1f, 1f) }
                if (wanted) p?.start()
            }
        }
    }

    private fun release() {
        player?.release()
        player = null
        prepared = false
    }

    fun close() {
        selected = false; wanted = false; ducked = false
        release()
        focus?.let { audio()?.abandonAudioFocusRequest(it) }
        focused = false
    }

    fun snapshot(): Snapshot? {
        if (!selected) return null
        val track = tracks.getOrNull(index)
        val p = player?.takeIf { prepared }
        if (track != null && artOf != index) { artOf = index; art = cover(track.file) }
        val now = MediaHub.NowPlaying(
            available = track != null, source = "Yerel Müzik",
            title = track?.title ?: if (scanned) "Müzik dosyası yok" else "Dosyalar aranıyor",
            artist = track?.artist.orEmpty(), art = art.takeIf { track != null },
            playing = p?.isPlaying == true || (p == null && wanted && track != null),
            durationMs = p?.duration?.toLong()?.takeIf { it > 0 } ?: track?.durationMs ?: 0L,
            positionMs = p?.currentPosition?.toLong() ?: 0L,
        )
        return Snapshot(now, list, index)
    }

    private fun cover(file: File): android.graphics.Bitmap? {
        val meta = MediaMetadataRetriever()
        return try {
            meta.setDataSource(file.path)
            meta.embeddedPicture?.let { bytes ->
                val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = maxOf(1, size.outWidth / 420) })
            }
        } catch (_: Exception) { null } finally { meta.release() }
    }
}
