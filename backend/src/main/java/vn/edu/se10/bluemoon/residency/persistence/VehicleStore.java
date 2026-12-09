package vn.edu.se10.bluemoon.residency.persistence;

import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class VehicleStore {
    public record Vehicle(long id, long householdId, String vehicleType, String plate, String status, Instant createdAt, Instant stoppedAt) { }
    private final JdbcTemplate jdbc;
    public VehicleStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    private Vehicle map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        Timestamp stopped = rs.getTimestamp("stopped_at");
        return new Vehicle(rs.getLong("id"), rs.getLong("household_id"), rs.getString("vehicle_type"), rs.getString("plate"), rs.getString("status"), rs.getTimestamp("created_at").toInstant(), stopped == null ? null : stopped.toInstant());
    }
    public List<Vehicle> list(long household, boolean active) {
        return jdbc.query("SELECT * FROM vehicles WHERE household_id=?" + (active ? " AND status='ACTIVE'" : "") + " ORDER BY id", this::map, household);
    }
    public Vehicle find(long id, boolean lock) {
        return jdbc.query("SELECT * FROM vehicles WHERE id=?" + (lock ? " FOR UPDATE" : ""), this::map, id).stream().findFirst().orElse(null);
    }
    public long count(long household, String type) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE household_id=? AND vehicle_type=? AND status='ACTIVE'", Long.class, household, type);
    }
    public boolean plateExists(String plate) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM vehicles WHERE active_plate=?)", Boolean.class, plate));
    }
    public long insert(long household, String type, String plate, long actor, Instant now) {
        var keys = new GeneratedKeyHolder();
        jdbc.update(c -> { var p = c.prepareStatement("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,?,?,'ACTIVE',?,?)", Statement.RETURN_GENERATED_KEYS); p.setLong(1,household); p.setString(2,type); p.setString(3,plate); p.setLong(4,actor); p.setTimestamp(5,Timestamp.from(now)); return p; }, keys);
        return keys.getKey().longValue();
    }
    public void stop(long id, long actor, Instant now) {
        jdbc.update("UPDATE vehicles SET status='INACTIVE',stopped_by=?,stopped_at=? WHERE id=?", actor, Timestamp.from(now), id);
    }
    public Map<String, Long> activeCounts(boolean lock) {
        Map<String,Long> counts = new HashMap<>();
        jdbc.query("SELECT v.household_id,v.vehicle_type FROM vehicles v JOIN households h ON h.id=v.household_id WHERE h.status='ACTIVE' AND v.status='ACTIVE' ORDER BY v.household_id,v.id" + (lock ? " FOR SHARE OF v" : ""), (org.springframework.jdbc.core.RowCallbackHandler) rs -> {
            String code = rs.getString(2).equals("CAR") ? "CAR_FEE" : "MOTORBIKE_FEE";
            counts.merge(rs.getLong(1) + ":" + code, 1L, Long::sum);
        });
        return counts;
    }
}
