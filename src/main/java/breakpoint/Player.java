package breakpoint;

import java.util.EnumMap;
import java.util.Map;

/** 접속한 사람(또는 봇)과 그 탱크. */
final class Player {

    static final int MAX_HP = 100;
    static final int MAX_FUEL = 100;

    final int id;
    final String token;
    String name;
    int chassis;
    boolean bot;
    WebServer.Connection connection;
    long lostAt;

    double x, y, fallSpeed, tilt;
    int facing = 1;
    int angle = 48;
    int power = 60;
    int hp = MAX_HP;
    double fuel = MAX_FUEL;
    boolean playing;
    boolean alive;
    int moving;

    Weapon weapon = Weapon.MAIN;
    final Map<Weapon, Integer> ammo = new EnumMap<>(Weapon.class);
    int shots, dealt, kills;

    Player(int id, String token) {
        this.id = id;
        this.token = token;
        reset();
    }

    void reset() {
        hp = MAX_HP;
        fuel = MAX_FUEL;
        alive = true;
        moving = 0;
        fallSpeed = 0;
        weapon = Weapon.MAIN;
        shots = dealt = kills = 0;
        for (Weapon w : Weapon.values()) ammo.put(w, w.ammo);
    }

    /** 몸통 가운데. 맞았는지는 여기서 잰다. */
    double centerX() { return x + Math.sin(tilt) * 7; }
    double centerY() { return y - Math.cos(tilt) * 7; }

    /** 포신이 도는 축. */
    double pivotX() { return x + Math.sin(tilt) * 11; }
    double pivotY() { return y - Math.cos(tilt) * 11; }

    Json position() {
        return Json.of("pos").put("id", id).put("x", x).put("y", y).put("tilt", tilt).put("facing", facing)
                .put("angle", angle).put("power", power).put("fuel", (int) fuel);
    }

    Json describe() {
        return position().put("name", name).put("chassis", chassis).put("bot", bot).put("hp", hp)
                .put("playing", playing).put("alive", alive).put("online", bot || connection != null)
                .put("weapon", weapon.ordinal()).put("ammo", ammo.values())
                .put("shots", shots).put("dealt", dealt).put("kills", kills);
    }
}
