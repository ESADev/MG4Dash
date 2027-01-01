package app.mg4dash.design

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/** The same synthesized key sound as design/sound.js, prepared once for immediate playback. */
internal class NativeDashboardTapSound {
    private val rate = 44100
    private var lastPitch = 1.0
    private var track: AudioTrack? = runCatching {
        val samples = render()
        AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate)
                .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(samples.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build().also { it.write(samples, 0, samples.size) }
    }.getOrNull()

    /** Call on an enabled control's pointer down, only while the sound setting is enabled. */
    fun play() {
        val audio = track ?: return
        runCatching {
            var pitch: Double
            do { pitch = 2.0.pow((Random.nextDouble() * 2 - 1) * 0.5 / 12) }
            while (abs(pitch - lastPitch) < 0.006)
            lastPitch = pitch
            val volume = (0.17 * 10.0.pow((Random.nextDouble() * 2 - 1) * 0.4 / 20)).toFloat()
            audio.pause()
            audio.reloadStaticData()
            audio.playbackRate = (rate * pitch).roundToInt()
            audio.setVolume(volume)
            audio.play()
        }
    }

    fun release() {
        track?.release()
        track = null
    }

    private fun render(): ShortArray {
        val n = (0.36 * rate).roundToInt()
        val dry = DoubleArray(n)
        val left = DoubleArray(n)
        val right = DoubleArray(n)
        var low = 0.0
        var fifth = 0.0
        fun swell(x: Double, duration: Double): Double {
            val e = min(1.0, x / duration)
            return e * e * (3 - 2 * e)
        }
        for (i in 0 until n) {
            val t = i.toDouble() / rate
            val late = max(0.0, t - 0.03)
            low += 2 * PI / rate * (196 + 50 * (1 - exp(-t * 45)))
            fifth += 2 * PI / rate * 370
            dry[i] = sin(low) * swell(t, 0.012) * exp(-t * 19) +
                0.2 * sin(fifth) * swell(late, 0.03) * exp(-late * 16)
        }
        fun echo(i: Int, delay: Double, gain: Double): Double {
            val k = i - (delay * rate).roundToInt()
            return if (k < 0) 0.0 else dry[k] * gain
        }
        var peak = 0.0
        for (i in 0 until n) {
            val end = min(1.0, (n - i) / (0.06 * rate))
            left[i] = (dry[i] + echo(i, 0.071, 0.13) + echo(i, 0.149, 0.05)) * end
            right[i] = (dry[i] + echo(i, 0.093, 0.13) + echo(i, 0.181, 0.05)) * end
            peak = max(peak, max(abs(left[i]), abs(right[i])))
        }
        return ShortArray(n * 2) { i ->
            (((if (i % 2 == 0) left[i / 2] else right[i / 2]) / peak) * Short.MAX_VALUE).roundToInt().toShort()
        }
    }
}
