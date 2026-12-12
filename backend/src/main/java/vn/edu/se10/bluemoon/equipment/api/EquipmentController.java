package vn.edu.se10.bluemoon.equipment.api;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.InvalidMediaTypeException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.equipment.application.EquipmentService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1")
public class EquipmentController {
    public record Equipment(long id, String name, boolean active) { }
    public record EquipmentSlots(long id, String name, List<Instant> takenSlots) { }
    public record Booking(long id, long equipmentId, String equipmentName, String householdCode,
                          Instant slotStart, String status, Instant createdAt, Instant returnedAt) { }

    private final EquipmentService service;
    private final ObjectMapper mapper;

    public EquipmentController(EquipmentService service, ObjectMapper mapper) {
        this.service = service;
        this.mapper = mapper;
    }

    @PostMapping("/equipment")
    public ResponseEntity<Equipment> create(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        service.admin(user);
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(user, json(request)));
    }

    @GetMapping("/equipment")
    public List<Equipment> all(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.all(user);
    }

    @PostMapping("/equipment/{id}/stop")
    public Equipment stop(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id) {
        return service.stop(user, id);
    }

    @GetMapping("/resident/equipment")
    public ResponseEntity<List<EquipmentSlots>> slots(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        service.household(user);
        if (!Set.of("date").containsAll(request.getParameterMap().keySet())) throw new BadRequestException("INVALID_FILTER");
        return noStore(service.slots(user, request.getParameter("date")));
    }

    @PostMapping("/resident/equipment-bookings")
    public ResponseEntity<Booking> book(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        service.household(user);
        return ResponseEntity.status(HttpStatus.CREATED).body(service.book(user, json(request)));
    }

    @GetMapping("/resident/equipment-bookings")
    public ResponseEntity<PageResponse<Booking>> residentBookings(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        return list(user, request, true);
    }

    @GetMapping("/equipment-bookings")
    public ResponseEntity<PageResponse<Booking>> adminBookings(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        return list(user, request, false);
    }

    @PostMapping("/resident/equipment-bookings/{id}/cancel")
    public Booking cancel(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id) {
        return service.cancel(user, id);
    }

    @PostMapping("/equipment-bookings/{id}/return")
    public Booking giveBack(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id) {
        return service.giveBack(user, id);
    }

    private ResponseEntity<PageResponse<Booking>> list(AuthenticatedUser user, HttpServletRequest request, boolean resident) {
        if (resident) service.household(user); // 403 trước 400
        if (!Set.of("page", "size").containsAll(request.getParameterMap().keySet())) throw new BadRequestException("INVALID_FILTER");
        int page;
        int size;
        try {
            page = Integer.parseInt(request.getParameter("page") == null ? "0" : request.getParameter("page"));
            size = Integer.parseInt(request.getParameter("size") == null ? "20" : request.getParameter("size"));
        } catch (NumberFormatException ex) {
            throw new BadRequestException("INVALID_FILTER");
        }
        return noStore(service.bookings(user, resident, page, size));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private JsonNode json(HttpServletRequest request) {
        try {
            if (request.getContentType() == null
                    || !MediaType.APPLICATION_JSON.isCompatibleWith(MediaType.parseMediaType(request.getContentType()))) {
                throw new BadRequestException("VALIDATION");
            }
            byte[] body = request.getInputStream().readNBytes(16_385);
            if (body.length > 16_384) throw new BadRequestException("VALIDATION");
            return mapper.readTree(body);
        } catch (IOException | tools.jackson.core.JacksonException | InvalidMediaTypeException ex) {
            throw new BadRequestException("VALIDATION");
        }
    }
}
