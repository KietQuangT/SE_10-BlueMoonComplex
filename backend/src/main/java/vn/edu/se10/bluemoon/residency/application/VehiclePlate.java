package vn.edu.se10.bluemoon.residency.application;

import java.util.Locale;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

public final class VehiclePlate {
    private VehiclePlate() { }
    public static String normalize(String value) {
        if (value == null) throw new BadRequestException("VALIDATION");
        String original = value.replaceAll("[\\p{javaWhitespace}.\\-]", "");
        if (!original.matches("[a-zA-ZĐđ0-9]+")) throw new BadRequestException("VALIDATION");
        String plate = original.toUpperCase(Locale.ROOT);
        if (!plate.matches("[A-ZĐ0-9]{4,15}")) throw new BadRequestException("VALIDATION");
        return plate;
    }
}
