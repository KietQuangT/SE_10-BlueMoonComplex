package vn.edu.se10.bluemoon.feedback.api;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.feedback.application.FeedbackService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@RestController
@RequestMapping("/api/v1")
public class FeedbackController {
    public record ImageInfo(long id, String contentType) { }
    public record FeedbackResponse(long id, String householdCode, String description, String status, Instant createdAt, Instant completedAt, List<ImageInfo> images, String assignee) { }
    public record PurgeResponse(int imagesDeleted, int descriptionsCleared) { }
    private final FeedbackService service;
    public FeedbackController(FeedbackService service) { this.service=service; }
    @PostMapping("/resident/feedback")
    public ResponseEntity<FeedbackResponse> submit(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        var multipart=org.springframework.web.util.WebUtils.getNativeRequest(request,MultipartHttpServletRequest.class);
        if (multipart==null)
            return ResponseEntity.status(HttpStatus.CREATED).body(service.submit(user,null,List.of(),true));
        boolean invalid=!Set.of("images").containsAll(multipart.getMultiFileMap().keySet()) || !Set.of("description").containsAll(multipart.getParameterMap().keySet());
        return ResponseEntity.status(HttpStatus.CREATED).body(service.submit(user,multipart.getParameter("description"),multipart.getFiles("images"),invalid));
    }
    @GetMapping({"/resident/feedback", "/feedback"})
    public ResponseEntity<PageResponse<FeedbackResponse>> list(@AuthenticationPrincipal AuthenticatedUser user, HttpServletRequest request) {
        if (!Set.of("page","size").containsAll(request.getParameterMap().keySet())) throw new BadRequestException("INVALID_FILTER");
        int page,size;
        try { page=Integer.parseInt(request.getParameter("page")==null ? "0" : request.getParameter("page")); size=Integer.parseInt(request.getParameter("size")==null ? "20" : request.getParameter("size")); }
        catch (NumberFormatException ex) { throw new BadRequestException("INVALID_FILTER"); }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(user,page,size));
    }
    @GetMapping({"/resident/feedback/{id}/images/{imageId}", "/feedback/{id}/images/{imageId}"})
    public ResponseEntity<byte[]> image(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id, @PathVariable long imageId) {
        var image=service.image(user,id,imageId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType(image.contentType())).body(image.content());
    }
    @PostMapping("/feedback/{id}/start")
    public FeedbackResponse start(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id, @RequestBody(required=false) java.util.Map<String,Object> body) {
        if (body==null || body.size()!=1 || !(body.get("assignee") instanceof String assignee)) throw new BadRequestException("VALIDATION");
        return service.start(user.userId(),id,assignee);
    }
    @PostMapping("/feedback/{id}/complete")
    public FeedbackResponse complete(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable long id) { return service.complete(user.userId(),id); }
    @PostMapping("/feedback/purge")
    public PurgeResponse purge(@AuthenticationPrincipal AuthenticatedUser user) { return service.purge(user.userId()); }
}
