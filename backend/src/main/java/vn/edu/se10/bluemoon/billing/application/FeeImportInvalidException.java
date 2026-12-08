package vn.edu.se10.bluemoon.billing.application;

import java.util.List;

public class FeeImportInvalidException extends RuntimeException {
    private final List<FeeImportCsv.RowError> errors;
    public FeeImportInvalidException(List<FeeImportCsv.RowError> errors) {
        super("Import không hợp lệ.");
        this.errors = List.copyOf(errors);
    }
    public List<FeeImportCsv.RowError> errors() { return errors; }
}
