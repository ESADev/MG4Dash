package app.mg4dash.design

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GeckoDashboardPreferencesImportTest {
    @Test fun preservesTurkishTextAndUnpairedUtf16() {
        assertEquals("Açık", GeckoDashboardPreferencesImport.decode("Açık".toByteArray(), 1, 0, 4))
        assertEquals("\uD800", GeckoDashboardPreferencesImport.decode(byteArrayOf(0, 0xd8.toByte()), 0, 0, 1))
    }

    @Test fun decodesOverlappingSnappyCopy() {
        // 6 bytes, literal "ab", then a four-byte copy from offset two.
        val block = byteArrayOf(6, 4, 97, 98, 1, 2)
        assertEquals("ababab", GeckoDashboardPreferencesImport.decode(block, 1, 1, 6))
        assertNull(GeckoDashboardPreferencesImport.decode(block, 1, 1, 5))
    }

    @Test fun rejectsCorruptOffsetsAndEncodedSizes() {
        assertNull(GeckoDashboardPreferencesImport.decode(byteArrayOf(6, 4, 97, 98, 1, 3), 1, 1, 6))
        assertNull(GeckoDashboardPreferencesImport.decode(byteArrayOf(0x80.toByte(), 0x80.toByte(), 0x40), 1, 1, 2))
        assertNull(GeckoDashboardPreferencesImport.decode(byteArrayOf(0xff.toByte()), 1, 0, 1))
    }
}
