package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 접속한 사람(또는 봇)과 그 탱크. */
final class Player {

    final int id;
    final String token;
    String name;
    Chassis chassis = Chassis.CRAWLER;
    boolean ready;
    boolean bot;
    WebServer.Connection connection;
    long lostAt;

    double x, y, fallSpeed, tilt;
    int facing = 1;
    int angle = 48;
    int power = 60;
    int hp;
    double fuel;
    boolean playing;
    boolean alive;
    int moving;

    Weapon weapon = Weapon.MAIN;
    final Map<Weapon, Integer> ammo = new EnumMap<>(Weapon.class);
    int shots, dealt, kills;

    /** 고른 아이템과, 이번 판에 이미 쓴 아이템. */
    final List<Item> items = new ArrayList<>(Arrays.asList(Item.RERUN, Item.HOTSWAP));
    final Set<Item> spent = EnumSet.noneOf(Item.class);
    boolean shield, rerun, calm, profiling;

    Player(int id, String token) {
        this.id = id;
        this.token = token;
        reset();
    }

    void reset() {
        hp = chassis.hp;
        fuel = chassis.fuel;
        alive = true;
        moving = 0;
        fallSpeed = 0;
        weapon = Weapon.MAIN;
        shots = dealt = kills = 0;
        spent.clear();
        endTurn();
        shield = false;
        for (Weapon w : Weapon.values()) ammo.put(w, w.ammo);
    }

    /** 이번 차례에만 듣는 효과를 끈다. */
    void endTurn() {
        rerun = calm = profiling = false;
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
        return position().put("name", name).put("chassis", chassis.ordinal()).put("ready", bot || ready)
                .put("maxHp", chassis.hp).put("maxFuel", chassis.fuel).put("items", ordinals(items)).put("spent", ordinals(spent))
                .put("shield", shield).put("rerun", rerun).put("calm", calm).put("profiling", profiling).put("bot", bot).put("hp", hp)
                .put("playing", playing).put("alive", alive).put("online", bot || connection != null)
                .put("weapon", weapon.ordinal()).put("ammo", ammo.values())
                .put("shots", shots).put("dealt", dealt).put("kills", kills);
    }

    private static List<Integer> ordinals(Collection<Item> items) {
        List<Integer> numbers = new ArrayList<>();
        for (Item item : items) numbers.add(item.ordinal());
        return numbers;
    }
}
