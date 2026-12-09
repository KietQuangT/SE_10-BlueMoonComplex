package vn.edu.se10.bluemoon.residency.api;
public record CreateVehicleRequest(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Pattern(regexp="CAR|MOTORBIKE") String vehicleType, @jakarta.validation.constraints.NotBlank String plate) { }
