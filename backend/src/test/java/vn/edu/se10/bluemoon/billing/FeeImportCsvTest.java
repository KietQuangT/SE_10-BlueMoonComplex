package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.billing.application.FeeImportCsv;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

class FeeImportCsvTest {
    private final FeeImportCsv parser = new FeeImportCsv();
    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    @Test void acceptsByteAndRowLimitsAndBom() {
        String header = "household_code,period,service,amount\n";
        String tail = ",2026-12,ELECTRICITY,0";
        String padded = header + "H".repeat(FeeImportCsv.MAX_BYTES - bytes(header).length - bytes(tail).length) + tail;
        assertEquals(FeeImportCsv.MAX_BYTES, bytes(padded).length);
        assertEquals(1, parser.parse(bytes(padded)).rows().size());
        assertEquals("IMPORT_TOO_LARGE", assertThrows(BadRequestException.class, () -> parser.parse(bytes(padded + " "))).code());
        StringBuilder many = new StringBuilder("household_code,period,service,amount\n");
        for (int i = 0; i < 5_000; i++) many.append('H').append(i).append(",2026-12,ELECTRICITY,0\n");
        assertEquals(5_000, parser.parse(bytes(many.toString())).rows().size());
        assertEquals("IMPORT_TOO_LARGE", assertThrows(BadRequestException.class, () -> parser.parse(bytes(many + "H5000,2026-12,ELECTRICITY,0\n"))).code());
        assertEquals(1, parser.parse(bytes("\uFEFF" + header + "H,2026-12,ELECTRICITY,0")).rows().size());
    }

    @Test void rejectsInvalidUtf8AndAmountsWithoutEchoingCells() {
        var encoding = assertThrows(FeeImportInvalidException.class, () -> parser.parse(new byte[]{(byte)0xC3, 0x28}));
        assertTrue(encoding.errors().isEmpty());
        assertTrue(assertThrows(FeeImportInvalidException.class, () -> parser.parse(bytes("wrong header"))).errors().isEmpty());
        assertTrue(assertThrows(FeeImportInvalidException.class, () -> parser.parse(bytes("household_code,period,service,amount"))).errors().isEmpty());
        var expectedCodes = List.of("FORMULA", "INVALID_AMOUNT", "COLUMN_COUNT", "INVALID_AMOUNT");
        var amounts = List.of("-1", "1.5", "1,000", "10000000000");
        for (int i = 0; i < amounts.size(); i++) {
            String amount = amounts.get(i);
            var result = parser.parse(bytes("household_code,period,service,amount\nH,2026-12,ELECTRICITY," + amount));
            assertEquals(expectedCodes.get(i), result.errors().getFirst().code());
        }
    }

    @Test void rejectsFormulaCellsAndDuplicateHouseholds() {
        for (String prefix : List.of("=", "+", "-", "@", "\t", "\r")) {
            var result = parser.parse(bytes("household_code,period,service,amount\n" + prefix + "H,2026-12,ELECTRICITY,1"));
            assertEquals("FORMULA", result.errors().getFirst().code());
        }
        assertEquals("FORMULA", parser.parse(bytes("household_code,period,service,amount\nH,2026-12,=ELECTRICITY,1")).errors().getFirst().code());
        var duplicate = parser.parse(bytes("household_code,period,service,amount\nH,2026-12,ELECTRICITY,1\nH,2026-12,ELECTRICITY,2"));
        assertEquals("DUPLICATE_HOUSEHOLD", duplicate.errors().getFirst().code());
    }
}
