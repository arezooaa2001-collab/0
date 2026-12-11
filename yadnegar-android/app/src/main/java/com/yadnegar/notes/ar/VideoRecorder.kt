package com.yadnegar.notes.ar

import android.content.Context
import android.media.MediaCodecList
import android.media.MediaFormat
import android.media.MediaRecorder
import android.os.Build
import android.util.Log
import android.view.Surface
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Records the AR view into an MP4 (H.264, with AAC sound from the microphone when [audio]).
 * The engine draws every frame into [surface]; the video has the screen's shape.
 * The file is written as `<name>.part` and only renamed to [file] once it is complete.
 */
class VideoRecorder(context: Context, val file: File, audio: Boolean, viewW: Int, viewH: Int) {

    val width: Int
    val height: Int
    private val part = File(file.path + ".part")
    private val recorder: MediaRecorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        MediaRecorder(context)
    } else {
        @Suppress("DEPRECATION")
        MediaRecorder()
    }
    val surface: Surface

    init {
        val (w, h) = pickSize(viewW, viewH)
        width = w
        height = h
        try {
            if (audio) recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
            recorder.setVideoSource(MediaRecorder.VideoSource.SURFACE)
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            recorder.setOutputFile(part.path)
            recorder.setVideoEncoder(MediaRecorder.VideoEncoder.H264)
            recorder.setVideoSize(w, h)
            recorder.setVideoFrameRate(30)
            recorder.setVideoEncodingBitRate(min(w * h * 30 / 6, 12_000_000))
            if (audio) {
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                recorder.setAudioSamplingRate(44100)
                recorder.setAudioEncodingBitRate(128_000)
                recorder.setAudioChannels(1)
            }
            recorder.prepare()
            surface = recorder.surface
            recorder.start()
        } catch (e: Exception) {
            recorder.release()
            part.delete()
            throw e
        }
        Log.i(TAG, "recording ${w}x$h, sound: $audio")
    }

    /** Finishes the file. Returns false (and leaves no file) if nothing usable was recorded. */
    fun finish(): Boolean {
        val ok = try {
            recorder.stop()
            true
        } catch (e: RuntimeException) {
            // stopped before the first frame arrived
            Log.w(TAG, "stop", e)
            false
        } finally {
            recorder.release()
        }
        if (!ok || part.length() == 0L || !part.renameTo(file)) {
            part.delete()
            return false
        }
        return true
    }

    private companion object {
        const val TAG = "YadnegarVideo"

        /** Largest video with the screen's shape that the phone's H.264 encoder takes. */
        fun pickSize(viewW: Int, viewH: Int): Pair<Int, Int> {
            val portrait = viewH >= viewW
            val ratio = min(viewW, viewH).toFloat() / max(max(viewW, viewH), 1)
            val caps = try {
                MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos
                    .filter { it.isEncoder && it.supportedTypes.any { t -> t.equals(MediaFormat.MIMETYPE_VIDEO_AVC, true) } }
                    .map { it.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities }
            } catch (_: Exception) {
                emptyList()
            }
            for (long in intArrayOf(1920, 1600, 1440, 1280, 1024, 960, 800, 720, 640)) {
                if (long > max(viewW, viewH) + 16) continue
                val short = ((long * ratio) / 16f).roundToInt() * 16
                val w = if (portrait) short else long
                val h = if (portrait) long else short
                if (caps.isEmpty() || caps.any { it.isSizeSupported(w, h) }) return w to h
            }
            return if (portrait) 368 to 640 else 640 to 368
        }
    }
}
