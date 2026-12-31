package app.mg4dash.design

import android.graphics.Canvas
import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Path
import java.util.IdentityHashMap

/** Hand-drawn 12 by 12 glyphs from design/pixel/icons.js. */
internal object NativePixelIcons {
    private val glyphs = mapOf(
        "seat" to ".##........./.###......../..##......../..##......../..###......./...##......./...#######../...########./....#######./....#....#../....#....#..",
        "seat-waves" to "............/........#.#./.......#.#../........#.#./.......#.#..",
        "helm" to "....####..../..##....##../.#........#./.#........#./##########.#/#...####...#/#....##....#/.#...##...#./.#...##...#./..##.##.##../....####....",
        "star" to ".....##...../.....##...../....####..../############/.##########./..########../...######.../..########../..###..###../.##......##.",
        "battery-heat" to "............/............/##########../#........#../#........###/#........###/#........###/#........#../##########..",
        "battery-heat-coil" to "............/............/............/............/...#..#...../..#.##.#..../.#..#..#....",
        "play" to "............/..##......../..####....../..######..../..########../..########../..######..../..####....../..##........",
        "pause" to "............/..###..###../..###..###../..###..###../..###..###../..###..###../..###..###../..###..###../..###..###..",
        "lock" to "....####..../...#....#.../...#....#.../...#....#.../..########../..########../..###..###../..###..###../..########../..########..",
        "fog" to "............/..###......./.####..####./#####......./#####..####./#####......./#####..####./.####......./..###..####.",
        "house" to ".....##...../....####..../...##..##.../..##....##../.##......##./############/.#........#./.#...##...#./.#...##...#./.#...##...#./.#...##...#./.##########.",
        "fan" to "....####..../....####..../.....##...../##...##...../###..##...../############/############/.....##..###/.....##...##/.....##...../....####..../....####....",
        "smartphone" to "...######.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#.##.#.../...######.../............",
        "zap" to "......###.../.....###..../....###...../...###....../..########../.########.../......###.../.....###..../....###...../...##......./..##......../............",
        "car" to "............/............/...######.../..#..#...#../.#...#....#./############/############/##..####..##/.#..#..#..#./..##....##../............/............",
        "phone" to "..###......./.#...#....../.#...#....../.#..#......./.#..#......./.##..#....../..#...#.##../..##...#..#./...##.....#./....##....#./......#####./............",
        "layout-grid" to "............/.####..####./.####..####./.####..####./.####..####./............/............/.####..####./.####..####./.####..####./.####..####./............",
        "settings" to ".....##...../..#.####.#../.##########./..###..###../.###....###./###......###/###......###/.###....###./..###..###../.##########./..#.####.#../.....##.....",
        "snowflake" to ".....##...../..#..##..#../...#.##.#.../.#..####..#./..#..##..#../############/############/..#..##..#../.#..####..#./...#.##.#.../..#..##..#../.....##....."
    ).mapValues { it.value.split('/') }

    private val rasterized = IdentityHashMap<List<Path>, List<String>>()

    /** Draw a named glyph in a square. Returns false when no hand-drawn glyph exists. */
    fun draw(canvas: Canvas, name: String, left: Float, top: Float, size: Float, color: Int): Boolean {
        val rows = glyphs[name] ?: return false
        drawRows(canvas, rows, left, top, size, color)
        return true
    }

    /** Match the original's 96×96 coverage test when there is no hand-drawn glyph. */
    fun drawPaths(canvas: Canvas, paths: List<Path>, size: Float, color: Int) {
        val rows = rasterized.getOrPut(paths) {
            val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            val source = Canvas(bitmap)
            source.scale(4f, 4f)
            val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 2f
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
            }
            paths.forEach { source.drawPath(it, stroke) }
            val pixels = IntArray(96 * 96)
            bitmap.getPixels(pixels, 0, 96, 0, 0, 96, 96)
            bitmap.recycle()
            List(12) { y -> buildString {
                for (x in 0 until 12) {
                    var alpha = 0
                    for (dy in 0 until 8) for (dx in 0 until 8) {
                        alpha += pixels[(y * 8 + dy) * 96 + x * 8 + dx] ushr 24
                    }
                    append(if (alpha > 3916) '#' else '.')
                }
            } }
        }
        drawRows(canvas, rows, 0f, 0f, size, color)
    }

    private fun drawRows(canvas: Canvas, rows: List<String>, left: Float, top: Float, size: Float, color: Int) {
        val paint = Paint().apply { this.color = color; style = Paint.Style.FILL; isAntiAlias = false }
        val cell = size / 12f
        rows.forEachIndexed { y, row ->
            row.forEachIndexed { x, value ->
                if (value == '#') canvas.drawRect(left + x * cell, top + y * cell, left + (x + 1) * cell, top + (y + 1) * cell, paint)
            }
        }
    }
}
