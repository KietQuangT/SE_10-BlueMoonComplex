package vn.edu.se10.bluemoon.residency.api;
import java.time.Instant;
public record VehicleResponse(long id, long householdId, String vehicleType, String plate, String status, Instant createdAt, Instant stoppedAt) { }
