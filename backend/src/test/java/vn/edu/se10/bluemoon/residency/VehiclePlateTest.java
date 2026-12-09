package vn.edu.se10.bluemoon.residency;

import static org.junit.jupiter.api.Assertions.*;
import java.util.Locale;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.residency.application.VehiclePlate;

class VehiclePlateTest {
    @Test void normalizesAndValidates() {
        assertEquals("29A12345", VehiclePlate.normalize(" 29 a-123.45 "));
        assertEquals("29A12345", VehiclePlate.normalize("29a-123.45"));
        assertEquals("29A12345", VehiclePlate.normalize(" 29 A 123 45 "));
        assertEquals("29A12345", VehiclePlate.normalize("29A12345"));
        assertEquals("29MĐ112345", VehiclePlate.normalize("29mđ1 123.45"));
        for (String plate : new String[]{"", "A-.", "ABC", "AB/C", "AB_C", "29Ê123", "ABCDEFGHIJKLMNOP"})
            assertThrows(RuntimeException.class, () -> VehiclePlate.normalize(plate));
        assertThrows(RuntimeException.class, () -> VehiclePlate.normalize(null));
        Locale original = Locale.getDefault();
        try { Locale.setDefault(Locale.forLanguageTag("tr-TR")); assertEquals("29I1234", VehiclePlate.normalize("29i1234")); }
        finally { Locale.setDefault(original); }
    }
    @Test void rejectsNonAsciiBeforeUppercasing() {
        for (String plate : new String[]{"29ß123", "29ı123", "29ﬁ123", "29Ê123", "29_123", "29/123"}) {
            var error=assertThrows(vn.edu.se10.bluemoon.common.error.BadRequestException.class, () -> VehiclePlate.normalize(plate));
            assertEquals("VALIDATION",error.code());
        }
        assertEquals("29MĐ12",VehiclePlate.normalize("29mđ12"));
    }

}
