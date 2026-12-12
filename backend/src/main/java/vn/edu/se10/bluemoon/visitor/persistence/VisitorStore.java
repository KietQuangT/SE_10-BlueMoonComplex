package vn.edu.se10.bluemoon.visitor.persistence;

import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import vn.edu.se10.bluemoon.visitor.api.VisitorController.VisitorResponse;

@Repository
public class VisitorStore {
    private final JdbcTemplate jdbc;
    public VisitorStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    public String lockHousehold(long id) {
        return jdbc.query("SELECT status FROM households WHERE id=? FOR UPDATE", (rs,n)->rs.getString(1),id).stream().findFirst().orElse(null);
    }
    public long countDay(long household, Instant start, Instant end) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE household_id=? AND visit_at>=? AND visit_at<?",Long.class,household,Timestamp.from(start),Timestamp.from(end));
    }
    public long insert(long household,long actor,String name,Instant visit,String plate,Instant now) {
        var keys=new GeneratedKeyHolder();
        jdbc.update(c->{ var p=c.prepareStatement("INSERT INTO visitors(household_id,created_by,visitor_name,visit_at,plate,created_at) VALUES(?,?,?,?,?,?)",Statement.RETURN_GENERATED_KEYS); p.setLong(1,household); p.setLong(2,actor); p.setString(3,name); p.setTimestamp(4,Timestamp.from(visit)); p.setString(5,plate); p.setTimestamp(6,Timestamp.from(now)); return p; },keys);
        return keys.getKey().longValue();
    }
    private static final String SELECT="SELECT v.id,h.household_code,v.visitor_name,v.visit_at,v.plate,v.created_at FROM visitors v JOIN households h ON h.id=v.household_id";
    private static VisitorResponse row(java.sql.ResultSet rs) throws java.sql.SQLException { return new VisitorResponse(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getTimestamp(4).toInstant(),rs.getString(5),rs.getTimestamp(6).toInstant()); }
    public VisitorResponse find(long id) { return jdbc.query(SELECT+" WHERE v.id=?",(rs,n)->row(rs),id).get(0); }
    public long count(Long household,Instant cutoff) {
        return household==null ? jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE visit_at>?",Long.class,Timestamp.from(cutoff)) : jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE visit_at>? AND household_id=?",Long.class,Timestamp.from(cutoff),household);
    }
    public List<VisitorResponse> list(Long household,Instant cutoff,int page,int size) {
        String where=" WHERE v.visit_at>?"+(household==null?"":" AND v.household_id=?");
        Object[] args=household==null?new Object[]{Timestamp.from(cutoff),size,(long)page*size}:new Object[]{Timestamp.from(cutoff),household,size,(long)page*size};
        return jdbc.query(SELECT+where+" ORDER BY v.visit_at DESC,v.id DESC LIMIT ? OFFSET ?",(rs,n)->row(rs),args);
    }
    public int purge(Instant cutoff) { return jdbc.update("DELETE FROM visitors WHERE visit_at<=?",Timestamp.from(cutoff)); }
}
