package vn.edu.se10.bluemoon.feedback.application;

import java.time.Clock;
import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.*;
import vn.edu.se10.bluemoon.feedback.api.FeedbackController.FeedbackResponse;
import vn.edu.se10.bluemoon.feedback.api.FeedbackController.PurgeResponse;
import vn.edu.se10.bluemoon.feedback.persistence.FeedbackStore;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@Service
public class FeedbackService {
    public static class RateLimited extends RuntimeException { }
    private final FeedbackStore store;
    private final FeedbackImageSanitizer sanitizer;
    private final AuditService audit;
    private final Clock clock;
    private final TransactionTemplate transaction;
    public FeedbackService(FeedbackStore store, FeedbackImageSanitizer sanitizer, AuditService audit, Clock clock, PlatformTransactionManager manager) {
        this.store=store; this.sanitizer=sanitizer; this.audit=audit; this.clock=clock; this.transaction=new TransactionTemplate(manager);
    }
    public FeedbackResponse submit(AuthenticatedUser user, String description, List<MultipartFile> files, boolean invalidParts) {
        long household=household(user);
        active(household);
        if (invalidParts) throw new BadRequestException("VALIDATION");
        if (description==null || description.isBlank()) throw new BadRequestException("VALIDATION");
        String clean=description.strip();
        if (clean.codePointCount(0,clean.length())>2000) throw new BadRequestException("VALIDATION");
        if (files.size()>3) throw new BadRequestException("FEEDBACK_TOO_MANY_IMAGES");
        limit(user.userId());
        var images=files.stream().map(sanitizer::sanitize).toList();
        return transaction.execute(status -> {
            store.lockUser(user.userId());
            limit(user.userId());
            active(household);
            long id=store.insert(household,user.userId(),clean,clock.instant());
            store.insertImages(id,images);
            audit.record(user.userId(),"FEEDBACK_SUBMITTED","Feedback",Long.toString(id),Map.of("householdId",Long.toString(household),"imageCount",Integer.toString(images.size())));
            return store.find(id);
        });
    }
    private void limit(long user) { if (store.countRecent(user,clock.instant().minus(Duration.ofHours(24)))>=10) throw new RateLimited(); }
    private void active(long household) { if (!"ACTIVE".equals(store.householdStatus(household))) throw new ConflictException("HOUSEHOLD_INACTIVE"); }
    public static long household(AuthenticatedUser user) { if (user.householdId()==null) throw new ForbiddenException("HOUSEHOLD_REQUIRED"); return user.householdId(); }
    @Transactional(readOnly=true)
    public PageResponse<FeedbackResponse> list(AuthenticatedUser user, boolean resident, int page, int size) {
        if (resident) household(user);
        if (page<0 || size<1 || size>100) throw new BadRequestException("INVALID_FILTER");
        Long owner=resident?user.userId():null;
        long count=store.count(owner);
        return new PageResponse<>(store.list(owner,page,size),page,size,count,(int)((count+size-1)/size));
    }
    @Transactional(readOnly=true)
    public FeedbackImageSanitizer.Image image(AuthenticatedUser user,boolean resident,long id,long imageId) {
        if (resident) household(user);
        var image=store.image(id,imageId,resident?user.userId():null);
        if (image==null) throw new NotFoundException("FEEDBACK_NOT_FOUND");
        return image;
    }
    @Transactional
    public PurgeResponse purge(long actor) {
        var now=clock.instant();
        int images=store.deleteImages(now.minus(Duration.ofDays(90)));
        int descriptions=store.clearDescriptions(now.atZone(ZoneId.of("Asia/Ho_Chi_Minh")).minusMonths(12).toInstant());
        audit.record(actor,"FEEDBACK_PURGED","Feedback",null,Map.of("imagesDeleted",Integer.toString(images),"descriptionsCleared",Integer.toString(descriptions)));
        return new PurgeResponse(images,descriptions);
    }
}
