package app.mg4dash.design

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets

/** Reads only formats verified against Gecko's local-storage database; never writes Gecko data. */
internal object GeckoDashboardPreferencesImport {
    private val keys = setOf("theme", "skin", "sound", "profileKey", "engineKey", "fastAt", "heatAt", "outsideAt", "profiles", "trackFavourites")

    fun read(context: Context): Map<String, String> {
        val mozilla = File(context.filesDir, "mozilla")
        val profile = findProfile(mozilla) ?: return emptyMap()
        val databases = (18792..18796).asSequence()
            .map { File(profile, "storage/default/http+++localhost+$it/ls/data.sqlite") }
            .filter { it.isFile }
        val values = mutableMapOf<String, MutableSet<String>>()
        for (database in databases) {
            for ((key, value) in readOrigin(database)) values.getOrPut(key) { mutableSetOf() }.add(value)
        }
        // The browser may have used a fallback port. Conflicting values do not identify the active origin.
        return values.mapNotNull { (key, candidates) -> candidates.singleOrNull()?.let { key to it } }.toMap()
    }

    private fun readOrigin(database: File): Map<String, String> {
        return try {
            val result = mutableMapOf<String, String>()
            SQLiteDatabase.openDatabase(database.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { db ->
                db.rawQuery("SELECT key, conversion_type, compression_type, value, utf16_length FROM data", null).use { cursor ->
                    while (cursor.moveToNext()) {
                        val key = cursor.getString(0) ?: continue
                        if (key !in keys || cursor.isNull(3)) continue
                        val conversion = cursor.getInt(1)
                        val compression = cursor.getInt(2)
                        val expectedLength = cursor.getInt(4)
                        val value = decode(cursor.getBlob(3), conversion, compression, expectedLength) ?: continue
                        result[key] = value
                    }
                }
            }
            result
        } catch (_: Exception) { emptyMap() }
    }

    private const val MAX_BYTES = 256 * 1024

    fun decode(stored: ByteArray, conversion: Int, compression: Int, expectedLength: Int): String? {
        if (conversion !in 0..1 || compression !in 0..1 || expectedLength !in 0..MAX_BYTES / 2 || stored.size > MAX_BYTES) return null
        val bytes = if (compression == 1) unsnappy(stored) ?: return null else stored
        // Gecko copies native char16_t bytes for NONE; Android is little-endian.
        val value = if (conversion == 0) {
            if (bytes.size % 2 != 0) return null
            String(CharArray(bytes.size / 2) { i ->
                ((bytes[i * 2].toInt() and 255) or ((bytes[i * 2 + 1].toInt() and 255) shl 8)).toChar()
            })
        } else try {
            StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
        } catch (_: java.nio.charset.CharacterCodingException) { return null }
        return value.takeIf { it.length == expectedLength }
    }

    /** Raw Snappy block: bounded preamble, literals and overlapping backreferences. */
    private fun unsnappy(input: ByteArray): ByteArray? {
        var src = 0
        var length = 0L
        var shift = 0
        var complete = false
        repeat(5) {
            if (!complete) {
                if (src >= input.size) return null
                val byte = input[src++].toInt() and 255
                length = length or ((byte and 127).toLong() shl shift)
                if (byte and 128 == 0) complete = true else shift += 7
            }
        }
        if (!complete || length > MAX_BYTES) return null
        val output = ByteArray(length.toInt())
        var dst = 0
        fun little(count: Int): Long? {
            if (count > input.size - src) return null
            var n = 0L
            repeat(count) { n = n or ((input[src++].toLong() and 255) shl (8 * it)) }
            return n
        }
        while (src < input.size && dst < output.size) {
            val tag = input[src++].toInt() and 255
            val kind = tag and 3
            if (kind == 0) {
                val code = tag ushr 2
                val len = if (code < 60) code.toLong() + 1 else (little(code - 59) ?: return null) + 1
                if (len > input.size - src || len > output.size - dst) return null
                val n = len.toInt()
                System.arraycopy(input, src, output, dst, n)
                src += n; dst += n
            } else {
                val len = if (kind == 1) 4 + ((tag ushr 2) and 7) else 1 + (tag ushr 2)
                val offset = if (kind == 1) ((tag and 0xe0).toLong() shl 3) or (little(1) ?: return null)
                    else little(if (kind == 2) 2 else 4) ?: return null
                if (offset == 0L || offset > dst || len > output.size - dst) return null
                repeat(len) { output[dst] = output[dst - offset.toInt()]; dst++ }
            }
        }
        return if (dst == output.size && src == input.size) output else null
    }

    private fun findProfile(mozilla: File): File? {
        val root = try { mozilla.canonicalFile } catch (_: Exception) { return null }
        val ini = File(root, "profiles.ini")
        val candidates = mutableListOf<File>()
        if (ini.isFile) {
            try {
                var section = ""
                var values = mutableMapOf<String, String>()
                fun collect() {
                    if (section.startsWith("Profile") && values["Default"] == "1" && values["IsRelative"] != "0") {
                        values["Path"]?.let { candidates.add(File(root, it)) }
                    }
                }
                ini.forEachLine { line ->
                    val clean = line.trim()
                    if (clean.startsWith("[") && clean.endsWith("]")) {
                        collect(); section = clean.substring(1, clean.length - 1); values = mutableMapOf()
                    } else if (!clean.startsWith(";") && '=' in clean) {
                        val pair = clean.split('=', limit = 2)
                        values[pair[0].trim()] = pair[1].trim()
                    }
                }
                collect()
            } catch (_: Exception) { return null }
        }
        if (candidates.isEmpty()) candidates.addAll(root.listFiles()?.filter { it.isDirectory && it.name.endsWith(".default") } ?: emptyList())
        val valid = candidates.mapNotNull {
            try { it.canonicalFile.takeIf { file -> file.isDirectory && file.parentFile == root } } catch (_: Exception) { null }
        }.distinct()
        return valid.singleOrNull()
    }
}
