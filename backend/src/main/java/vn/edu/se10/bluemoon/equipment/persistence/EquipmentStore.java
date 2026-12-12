package vn.edu.se10.bluemoon.equipment.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import vn.edu.se10.bluemoon.equipment.api.EquipmentController.Booking;
import vn.edu.se10.bluemoon.equipment.api.EquipmentController.Equipment;
import vn.edu.se10.bluemoon.equipment.api.EquipmentController.EquipmentSlots;

@Repository
public class EquipmentStore {
    private static final String EQUIPMENT = "SELECT id,name,stopped_at IS NULL FROM equipment";
    private static final String BOOKING = "SELECT b.id,b.equipment_id,e.name,h.household_code,b.slot_start,b.status,b.created_at,b.returned_at"
            + " FROM equipment_bookings b JOIN equipment e ON e.id=b.equipment_id JOIN households h ON h.id=b.household_id";

    private final JdbcTemplate jdbc;

    public EquipmentStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public long insertEquipment(String name) {
        var keys = new GeneratedKeyHolder();
        jdbc.update(c -> {
            var p = c.prepareStatement("INSERT INTO equipment(name) VALUES(?)", Statement.RETURN_GENERATED_KEYS);
            p.setString(1, name);
            return p;
        }, keys);
        return keys.getKey().longValue();
    }

    public Equipment findEquipment(long id) {
        return jdbc.query(EQUIPMENT + " WHERE id=?", (rs, n) -> equipment(rs), id).get(0);
    }

    public List<Equipment> allEquipment() {
        return jdbc.query(EQUIPMENT + " ORDER BY id", (rs, n) -> equipment(rs));
    }

    /** Khóa dòng món; trả về true nếu đã ngừng, rỗng nếu không tồn tại. */
    public Optional<Boolean> lockEquipment(long id) {
        return jdbc.query("SELECT stopped_at IS NOT NULL FROM equipment WHERE id=? FOR UPDATE", (rs, n) -> rs.getBoolean(1), id)
                .stream().findFirst();
    }

    public int stop(long id, Instant now) {
        return jdbc.update("UPDATE equipment SET stopped_at=? WHERE id=? AND stopped_at IS NULL", Timestamp.from(now), id);
    }

    public List<EquipmentSlots> slots(Instant start, Instant end) {
        Map<Long, EquipmentSlots> byId = new LinkedHashMap<>();
        jdbc.query("SELECT e.id,e.name,b.slot_start FROM equipment e LEFT JOIN equipment_bookings b"
                        + " ON b.equipment_id=e.id AND b.status<>'CANCELLED' AND b.slot_start>=? AND b.slot_start<?"
                        + " WHERE e.stopped_at IS NULL ORDER BY e.id,b.slot_start",
                rs -> {
                    long id = rs.getLong(1);
                    var item = byId.get(id);
                    if (item == null) byId.put(id, item = new EquipmentSlots(id, rs.getString(2), new ArrayList<>()));
                    Timestamp slot = rs.getTimestamp(3);
                    if (slot != null) item.takenSlots().add(slot.toInstant());
                }, Timestamp.from(start), Timestamp.from(end));
        return List.copyOf(byId.values());
    }

    public String lockHousehold(long id) {
        return jdbc.query("SELECT status FROM households WHERE id=? FOR UPDATE", (rs, n) -> rs.getString(1), id)
                .stream().findFirst().orElse(null);
    }

    public long countUpcoming(long household, Instant now) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings WHERE household_id=? AND status='BOOKED' AND slot_start>?",
                Long.class, household, Timestamp.from(now));
    }

    public long insertBooking(long equipmentId, long household, Instant slot, Instant now) {
        var keys = new GeneratedKeyHolder();
        jdbc.update(c -> {
            var p = c.prepareStatement("INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at)"
                    + " VALUES(?,?,?,'BOOKED',?)", Statement.RETURN_GENERATED_KEYS);
            p.setLong(1, equipmentId);
            p.setLong(2, household);
            p.setTimestamp(3, Timestamp.from(slot));
            p.setTimestamp(4, Timestamp.from(now));
            return p;
        }, keys);
        return keys.getKey().longValue();
    }

    /** household null = mọi hộ. */
    public Optional<Booking> findBooking(long id, Long household) {
        var rows = household == null
                ? jdbc.query(BOOKING + " WHERE b.id=?", (rs, n) -> booking(rs), id)
                : jdbc.query(BOOKING + " WHERE b.id=? AND b.household_id=?", (rs, n) -> booking(rs), id, household);
        return rows.stream().findFirst();
    }

    public long householdOf(long bookingId) {
        return jdbc.queryForObject("SELECT household_id FROM equipment_bookings WHERE id=?", Long.class, bookingId);
    }

    public int cancel(long id) {
        return jdbc.update("UPDATE equipment_bookings SET status='CANCELLED' WHERE id=? AND status='BOOKED'", id);
    }

    public int giveBack(long id, Instant now) {
        return jdbc.update("UPDATE equipment_bookings SET status='RETURNED',returned_at=? WHERE id=? AND status='BOOKED'",
                Timestamp.from(now), id);
    }

    public long countBookings(Long household) {
        return household == null
                ? jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings", Long.class)
                : jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings WHERE household_id=?", Long.class, household);
    }

    public List<Booking> bookings(Long household, int page, int size) {
        String where = household == null ? "" : " WHERE b.household_id=?";
        Object[] args = household == null ? new Object[]{size, (long) page * size} : new Object[]{household, size, (long) page * size};
        return jdbc.query(BOOKING + where + " ORDER BY b.slot_start DESC,b.id DESC LIMIT ? OFFSET ?", (rs, n) -> booking(rs), args);
    }

    private static Equipment equipment(ResultSet rs) throws SQLException {
        return new Equipment(rs.getLong(1), rs.getString(2), rs.getBoolean(3));
    }

    private static Booking booking(ResultSet rs) throws SQLException {
        Timestamp returned = rs.getTimestamp(8);
        return new Booking(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getTimestamp(5).toInstant(),
                rs.getString(6), rs.getTimestamp(7).toInstant(), returned == null ? null : returned.toInstant());
    }
}
