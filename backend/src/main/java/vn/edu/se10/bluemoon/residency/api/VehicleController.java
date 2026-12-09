package vn.edu.se10.bluemoon.residency.api;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.common.error.ForbiddenException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.residency.application.VehicleService;

@RestController
@RequestMapping("/api/v1")
public class VehicleController {
    private final VehicleService service;
    public VehicleController(VehicleService service) { this.service=service; }
    @PostMapping("/households/{householdId}/vehicles") @ResponseStatus(HttpStatus.CREATED)
    public VehicleResponse create(@PathVariable long householdId, @jakarta.validation.Valid @RequestBody CreateVehicleRequest request, @AuthenticationPrincipal AuthenticatedUser user) { return service.create(householdId,request,user.userId()); }
    @GetMapping("/households/{householdId}/vehicles")
    public List<VehicleResponse> list(@PathVariable long householdId) { return service.list(householdId,false); }
    @PostMapping("/vehicles/{id}/stop")
    public VehicleResponse stop(@PathVariable long id, @AuthenticationPrincipal AuthenticatedUser user) { return service.stop(id,user.userId()); }
    @GetMapping("/resident/vehicles")
    public ResponseEntity<List<VehicleResponse>> resident(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        if (request.getParameterNames().hasMoreElements()) throw new BadRequestException("INVALID_FILTER");
        if (user.householdId() == null) throw new ForbiddenException("HOUSEHOLD_REQUIRED");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(user.householdId(),true));
    }
}
