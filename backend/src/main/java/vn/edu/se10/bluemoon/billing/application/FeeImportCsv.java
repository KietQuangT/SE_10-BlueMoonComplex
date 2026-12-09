package vn.edu.se10.bluemoon.billing.application;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

@Component
public class FeeImportCsv {
    public static final int MAX_BYTES = 2_097_152;
    public static final int MAX_ROWS = 5_000;
    private static final Pattern PERIOD = Pattern.compile("[0-9]{4}-(0[1-9]|1[0-2])");
    private static final Pattern AMOUNT = Pattern.compile("[0-9]{1,10}");
    public record CsvRow(int line, String householdCode, String period, String service, BigDecimal amount) { }
    public record RowError(int line, String code) { }
    public record Parsed(List<CsvRow> rows, List<RowError> errors) { }

    public Parsed parse(byte[] bytes) {
        if (bytes.length > MAX_BYTES) throw new BadRequestException("IMPORT_TOO_LARGE");
        final String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            throw new FeeImportInvalidException(List.of());
        }
        String content = text.startsWith("\uFEFF") ? text.substring(1) : text;
        String[] lines = content.split("\n", -1);
        for (int i = 0; i < lines.length; i++) if (lines[i].endsWith("\r")) lines[i] = lines[i].substring(0, lines[i].length() - 1);
        int count = lines.length;
        if (count > 0 && lines[count - 1].isEmpty()) count--;
        List<RowError> errors = new ArrayList<>();
        if (count == 0 || !"household_code,period,service,amount".equals(lines[0])) {
            throw new FeeImportInvalidException(List.of());
        }
        if (count <= 1) {
            throw new FeeImportInvalidException(List.of());
        }
        if (count - 1 > MAX_ROWS) throw new BadRequestException("IMPORT_TOO_LARGE");
        List<CsvRow> rows = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 1; i < count; i++) {
            String[] cells = lines[i].split(",", -1);
            if (cells.length != 4 || lines[i].indexOf('"') >= 0) {
                errors.add(new RowError(i + 1, "COLUMN_COUNT"));
                continue;
            }
            boolean formula = false;
            for (String cell : cells) if (!cell.isEmpty() && "=+-@\t\r".indexOf(cell.charAt(0)) >= 0) formula = true;
            if (formula) { errors.add(new RowError(i + 1, "FORMULA")); continue; }
            if (cells[0].isBlank()) {
                errors.add(new RowError(i + 1, "UNKNOWN_HOUSEHOLD"));
                continue;
            }
            if (!PERIOD.matcher(cells[1]).matches()) {
                errors.add(new RowError(i + 1, "PERIOD_MISMATCH"));
                continue;
            }
            if (!AMOUNT.matcher(cells[3]).matches()) {
                errors.add(new RowError(i + 1, "INVALID_AMOUNT"));
                continue;
            }
            if (!Set.of("ELECTRICITY", "WATER", "INTERNET").contains(cells[2])) {
                errors.add(new RowError(i + 1, "SERVICE_MISMATCH"));
                continue;
            }
            if (!seen.add(cells[0])) { errors.add(new RowError(i + 1, "DUPLICATE_HOUSEHOLD")); continue; }
            rows.add(new CsvRow(i + 1, cells[0], cells[1], cells[2], new BigDecimal(cells[3])));
        }
        return new Parsed(List.copyOf(rows), List.copyOf(errors));
    }
}
