package app.mg4dash.design

import app.mg4dash.car.DriveSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DesignServerTest {
    @Test fun `the part of a clip the decoder asks for`() {
        assertEquals(0L..99L, DesignServer.part("bytes=0-", 100))
        assertEquals(10L..19L, DesignServer.part("bytes=10-19", 100))
        assertEquals(90L..99L, DesignServer.part("bytes=90-500", 100))
        assertEquals(95L..99L, DesignServer.part("bytes=-5", 100))
        assertNull(DesignServer.part(null, 100))
        assertNull(DesignServer.part("bytes=100-", 100))
        assertNull(DesignServer.part("bytes=-", 100))
    }

    /** MG4Control's scale (CustomDriveScale): the A9 cars count power from the drive modes' eco. */
    @Test fun `custom power values`() {
        assertEquals(listOf(2, 3, 4), (0..2).map { DriveSettings.customPowerValue(it, DriveSettings.Route.A9) })
        assertEquals(listOf(1, 2, 3), (0..2).map { DriveSettings.customPowerValue(it, DriveSettings.Route.VSM_68) })
        assertNull(DriveSettings.customPowerValue(3, DriveSettings.Route.A9))
    }

    /** The words the page sends are the ones it shows: each must be known here. */
    @Test fun `the page's choices are known to the car side`() {
        val page = java.io.File("../design/app.js").readText()
        for (word in DesignCar.MODES.keys + DesignCar.POWER + DesignCar.COMFORT + DesignCar.REGEN + DesignCar.CURRENT.dropLast(1) + DesignCar.ENGINES.keys)
            assertEquals("$word in design/app.js", true, "'$word'" in page)
    }
}
