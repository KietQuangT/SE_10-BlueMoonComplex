package vn.edu.se10.bluemoon.billing.persistence;

public enum CalculationMethod {
    AREA, PER_HOUSEHOLD, PER_VEHICLE, IMPORTED, PER_MEMBER;

    /** Số lượng đếm theo hộ (xe, người): hộ có 0 thì không có dòng. */
    public boolean counted() {
        return this == PER_VEHICLE || this == PER_MEMBER;
    }
}
