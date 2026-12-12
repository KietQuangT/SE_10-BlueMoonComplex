package vn.edu.se10.bluemoon.feedback.persistence;

import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import vn.edu.se10.bluemoon.feedback.api.FeedbackController.FeedbackResponse;
import vn.edu.se10.bluemoon.feedback.api.FeedbackController.ImageInfo;
import vn.edu.se10.bluemoon.feedback.application.FeedbackImageSanitizer.Image;

@Repository
public class FeedbackStore {
    private final JdbcTemplate jdbc;
    public FeedbackStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    public void lockUser(long user) { jdbc.queryForObject("SELECT id FROM users WHERE id=? FOR UPDATE", Long.class, user); }
    public String householdStatus(long household, boolean lock) { return jdbc.query("SELECT status FROM households WHERE id=?" + (lock ? " FOR SHARE" : ""), (rs,n)->rs.getString(1), household).stream().findFirst().orElse(null); }
    public long countRecent(long user, Instant since) { return jdbc.queryForObject("SELECT COUNT(*) FROM feedback WHERE created_by=? AND created_at>?", Long.class,user,Timestamp.from(since)); }
    public long insert(long household, long user, String description, Instant now) {
        var keys = new GeneratedKeyHolder();
        jdbc.update(c -> { var p=c.prepareStatement("INSERT INTO feedback(household_id,created_by,description,status,created_at) VALUES(?,?,?,'NEW',?)",Statement.RETURN_GENERATED_KEYS); p.setLong(1,household); p.setLong(2,user); p.setString(3,description); p.setTimestamp(4,Timestamp.from(now)); return p; }, keys);
        return keys.getKey().longValue();
    }
    public void insertImages(long feedback, List<Image> images) {
        for (int i=0;i<images.size();i++) jdbc.update("INSERT INTO feedback_images(feedback_id,position,content_type,content) VALUES(?,?,?,?)", feedback,i+1,images.get(i).contentType(),images.get(i).content());
    }
    public FeedbackResponse find(long id) {
        return jdbc.query("SELECT f.id,h.household_code,f.description,f.status,f.created_at,f.completed_at,f.assignee FROM feedback f JOIN households h ON h.id=f.household_id WHERE f.id=?", (rs,n)->new FeedbackResponse(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getTimestamp(5).toInstant(),rs.getTimestamp(6)==null?null:rs.getTimestamp(6).toInstant(),images(rs.getLong(1)),rs.getString(7)),id).stream().findFirst().orElse(null);
    }
    private List<ImageInfo> images(long id) { return jdbc.query("SELECT id,content_type FROM feedback_images WHERE feedback_id=? ORDER BY position",(rs,n)->new ImageInfo(rs.getLong(1),rs.getString(2)),id); }
    public List<FeedbackResponse> list(Long owner, int page, int size) {
        String where = owner == null ? "" : " WHERE f.created_by=?";
        Object[] args = owner == null ? new Object[]{size,(long)page*size} : new Object[]{owner,size,(long)page*size};
        return jdbc.query("SELECT f.id,h.household_code,f.description,f.status,f.created_at,f.completed_at,f.assignee FROM feedback f JOIN households h ON h.id=f.household_id"+where+" ORDER BY f.created_at DESC,f.id DESC LIMIT ? OFFSET ?",(rs,n)->new FeedbackResponse(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getTimestamp(5).toInstant(),rs.getTimestamp(6)==null?null:rs.getTimestamp(6).toInstant(),images(rs.getLong(1)),rs.getString(7)),args);
    }
    public long count(Long owner) { return owner==null ? jdbc.queryForObject("SELECT COUNT(*) FROM feedback",Long.class) : jdbc.queryForObject("SELECT COUNT(*) FROM feedback WHERE created_by=?",Long.class,owner); }
    public Image image(long feedback,long image,Long owner) {
        String sql="SELECT i.content_type,i.content FROM feedback_images i JOIN feedback f ON f.id=i.feedback_id WHERE f.id=? AND i.id=?";
        return (owner==null ? jdbc.query(sql,(rs,n)->new Image(rs.getString(1),rs.getBytes(2)),feedback,image) : jdbc.query(sql+" AND f.created_by=?",(rs,n)->new Image(rs.getString(1),rs.getBytes(2)),feedback,image,owner)).stream().findFirst().orElse(null);
    }
    public record Transition(String status, long createdBy) { }
    public Transition lockForTransition(long id) { return jdbc.query("SELECT status,created_by FROM feedback WHERE id=? FOR UPDATE",(rs,n)->new Transition(rs.getString(1),rs.getLong(2)),id).stream().findFirst().orElse(null); }
    public void start(long id, String assignee) { jdbc.update("UPDATE feedback SET status='IN_PROGRESS',assignee=? WHERE id=?",assignee,id); }
    public void complete(long id, Instant now) { jdbc.update("UPDATE feedback SET status='COMPLETED',completed_at=? WHERE id=?",Timestamp.from(now),id); }
    public int deleteImages(Instant cutoff) { return jdbc.update("DELETE i FROM feedback_images i JOIN feedback f ON f.id=i.feedback_id WHERE f.completed_at<=?",Timestamp.from(cutoff)); }
    public int clearDescriptions(Instant cutoff) { return jdbc.update("UPDATE feedback SET description=NULL WHERE completed_at<=? AND description IS NOT NULL",Timestamp.from(cutoff)); }
}
