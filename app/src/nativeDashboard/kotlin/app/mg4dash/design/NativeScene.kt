package app.mg4dash.design

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import android.widget.FrameLayout
import android.widget.ImageView
import java.util.concurrent.Executors

/** A single local video layer over the last successfully decoded parked image. */
internal class NativeScene(context: Context) : FrameLayout(context) {
    private val still = ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_XY }
    private val video = TextureView(context).apply { isOpaque = false }
    private val decoder = Executors.newSingleThreadExecutor()
    private var player: MediaPlayer? = null
    private var surface: Surface? = null
    private var paused = false
    private var released = false
    private var pending: Request? = null
    private var decoded: Bitmap? = null
    private var videoStarted = false
    private var prepared = false

    private class Request(
        val pose: String,
        val day: Boolean,
        val clip: String?,
        val loop: Boolean,
        var completion: (() -> Unit)?
    ) { var finished = false }

    init {
        addView(video, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(still, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        video.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                surface?.release()
                surface = Surface(texture)
                pending?.let { if (it.clip != null && !it.finished && player == null) prepare(it) }
            }
            override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = Unit
            override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                stopPlayer()
                surface?.release()
                surface = null
                // A pending clip can be prepared again when Android recreates its surface.
                return true
            }
            override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit
        }
    }

    /** Must be called on the UI thread, as must the lifecycle methods. */
    fun show(pose: String, day: Boolean, clip: String? = null, loop: Boolean = false, whenFinished: (() -> Unit)? = null) {
        if (released) {
            if (clip != null && !loop) whenFinished?.invoke()
            return
        }
        val request = Request(pose, day, clip, loop, whenFinished)
        pending = request
        stopPlayer()
        decoded?.recycle()
        decoded = null
        val look = if (day) "day" else "night"
        decoder.execute {
            val bitmap = try {
                context.assets.open("design/media/${pose}-${look}.webp").use { BitmapFactory.decodeStream(it) }
            } catch (_: Exception) { null }
            post {
                if (released || pending !== request) {
                    bitmap?.recycle()
                } else if (bitmap != null) {
                    decoded?.recycle()
                    decoded = bitmap
                    if (request.clip == null || videoStarted || request.finished) applyDecoded()
                }
            }
        }
        if (clip != null && surface != null) prepare(request)
    }

    private fun applyDecoded() {
        val bitmap = decoded ?: return
        decoded = null
        still.setImageBitmap(bitmap)
    }

    private fun prepare(request: Request) {
        val target = surface ?: return
        if (released || pending !== request || request.clip == null) return
        val media = MediaPlayer()
        player = media
        try {
            val look = if (request.day) "day" else "night"
            context.assets.openFd("design/media/${request.clip}-${look}.mp4").use {
                media.setDataSource(it.fileDescriptor, it.startOffset, it.length)
            }
            media.setSurface(target)
            media.setVolume(0f, 0f)
            media.isLooping = request.loop
            media.setOnPreparedListener {
                if (pending === request && player === media) {
                    prepared = true
                    if (!paused) it.start()
                }
            }
            media.setOnInfoListener { _, what, _ ->
                if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START && pending === request && player === media) {
                    videoStarted = true
                    applyDecoded()
                    video.bringToFront()
                }
                false
            }
            media.setOnCompletionListener {
                if (pending === request && player === media && !request.loop) finish(request, true)
            }
            media.setOnErrorListener { _, _, _ ->
                if (pending === request && player === media) finish(request, false)
                true
            }
            media.prepareAsync()
        } catch (_: Exception) {
            if (pending === request && player === media) finish(request, false)
        }
    }

    private fun finish(request: Request, success: Boolean) {
        stopPlayer()
        if (success) applyDecoded() else { decoded?.recycle(); decoded = null }
        // Keep a completed clip from being retried when the surface is recreated.
        request.finished = true
        if (!success) pending = null
        if (!request.loop) {
            val callback = request.completion
            request.completion = null
            callback?.invoke()
        }
    }

    private fun stopPlayer() {
        still.bringToFront()
        videoStarted = false
        prepared = false
        player?.release()
        player = null
    }

    fun pause() {
        if (released) return
        paused = true
        try { if (player?.isPlaying == true) player?.pause() } catch (_: IllegalStateException) { }
    }

    fun resume() {
        if (released) return
        paused = false
        // Before preparation completes, onPrepared starts playback instead.
        try { if (prepared) player?.start() } catch (_: IllegalStateException) { }
    }

    fun release() {
        if (released) return
        released = true
        pending = null
        stopPlayer()
        surface?.release()
        surface = null
        decoder.shutdownNow()
        decoded?.recycle()
        decoded = null
        still.setImageDrawable(null)
    }
}
