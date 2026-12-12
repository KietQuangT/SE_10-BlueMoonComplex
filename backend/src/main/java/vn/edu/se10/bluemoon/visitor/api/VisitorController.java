package vn.edu.se10.bluemoon.visitor.api;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.visitor.application.VisitorService;

@RestController
@RequestMapping("/api/v1")
public class VisitorController {
    public record VisitorResponse(long id,String householdCode,String visitorName,Instant visitAt,String plate,Instant createdAt) { }
    private final VisitorService service;
    private final ObjectMapper mapper;
    public VisitorController(VisitorService service,ObjectMapper mapper) { this.service=service; this.mapper=mapper; }
    @PostMapping("/resident/visitors")
    public ResponseEntity<VisitorResponse> register(@AuthenticationPrincipal AuthenticatedUser user,HttpServletRequest request) {
        service.household(user);
        try {
            if (request.getContentType()==null || !MediaType.APPLICATION_JSON.isCompatibleWith(MediaType.parseMediaType(request.getContentType()))) throw new BadRequestException("VALIDATION");
            byte[] body=request.getInputStream().readNBytes(16_385);
            if (body.length>16_384) throw new BadRequestException("VALIDATION");
            return ResponseEntity.status(HttpStatus.CREATED).body(service.register(user,mapper.readTree(body)));
        } catch (IOException | tools.jackson.core.JacksonException | org.springframework.http.InvalidMediaTypeException ex) { throw new BadRequestException("VALIDATION"); }
    }
    @GetMapping("/resident/visitors")
    public ResponseEntity<PageResponse<VisitorResponse>> residentList(@AuthenticationPrincipal AuthenticatedUser user,HttpServletRequest request) { return list(user,request,true); }
    @GetMapping("/visitors")
    public ResponseEntity<PageResponse<VisitorResponse>> adminList(@AuthenticationPrincipal AuthenticatedUser user,HttpServletRequest request) { return list(user,request,false); }
    private ResponseEntity<PageResponse<VisitorResponse>> list(AuthenticatedUser user,HttpServletRequest request,boolean resident) {
        if (!Set.of("page","size").containsAll(request.getParameterMap().keySet())) throw new BadRequestException("INVALID_FILTER");
        int page,size;
        try { page=Integer.parseInt(request.getParameter("page")==null?"0":request.getParameter("page")); size=Integer.parseInt(request.getParameter("size")==null?"20":request.getParameter("size")); }
        catch (NumberFormatException ex) { throw new BadRequestException("INVALID_FILTER"); }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(user,resident,page,size));
    }
    @PostMapping("/visitors/purge")
    public Map<String,Integer> purge(@AuthenticationPrincipal AuthenticatedUser user) { return Map.of("deleted",service.purge(user)); }
}
