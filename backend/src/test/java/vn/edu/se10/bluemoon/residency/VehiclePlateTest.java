package vn.edu.se10.bluemoon.residency;

import static org.junit.jupiter.api.Assertions.*;
import java.util.Locale;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.residency.application.VehiclePlate;

class VehiclePlateTest {
    @Test void normalizesAndValidates() {
        assertEquals("29A12345", VehiclePlate.normalize(" 29 a-123.45 "));
        assertEquals("29MĐ112345", VehiclePlate.normalize("29mđ1 123.45"));
        for (String plate : new String[]{"", "A-.", "ABC", "AB/C", "29Ê123", "ABCDEFGHIJKLMNOP"})
            assertThrows(RuntimeException.class, () -> VehiclePlate.normalize(plate));
        Locale original = Locale.getDefault();
        try { Locale.setDefault(Locale.forLanguageTag("tr-TR")); assertEquals("29I1234", VehiclePlate.normalize("29i1234")); }
        finally { Locale.setDefault(original); }
    }
}
