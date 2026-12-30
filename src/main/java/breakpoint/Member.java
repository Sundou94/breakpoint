package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 접속한 사람(또는 워커)과 그 상태. */
final class Member {

    final int id;
    final String token;
    String name;
    Profile profile = Profile.CRAWLER;
    boolean ready;
    boolean worker;
    WebServer.Connection connection;
    long lostAt;

    double x, y, fallSpeed;
    int facing = 1;
    int angle = 48;
    int power = 60;
    int hp;
    double fuel;
    boolean playing;
    boolean alive;
    int moving;

    Runner runner = Runner.MAIN;
    final Map<Runner, Integer> ammo = new EnumMap<>(Runner.class);
    int shots, dealt, kills;

    /** 고른 아이템과, 이번 판에 이미 쓴 아이템. */
    final List<Task> items = new ArrayList<>(Arrays.asList(Task.RERUN, Task.HOTSWAP));
    final Set<Task> spent = EnumSet.noneOf(Task.class);
    boolean shield, rerun, calm, profiling;

    Member(int id, String token) {
        this.id = id;
        this.token = token;
        reset();
    }

    void reset() {
        hp = profile.hp;
        fuel = profile.fuel;
        alive = true;
        moving = 0;
        fallSpeed = 0;
        runner = Runner.MAIN;
        shots = dealt = kills = 0;
        spent.clear();
        endTurn();
        shield = false;
        for (Runner w : Runner.values()) ammo.put(w, w.ammo);
    }

    /** 이번 차례에만 듣는 효과를 끈다. */
    void endTurn() {
        rerun = calm = profiling = false;
    }

    /** 몸통 가운데. 맞았는지는 여기서 잰다. */
    double centerX() { return x; }
    double centerY() { return y - 3; }

    /** 포신이 도는 축. */
    double pivotX() { return x; }
    double pivotY() { return y - 5; }

    Json position() {
        return Json.of("pos").put("id", id).put("x", x).put("y", y).put("facing", facing)
                .put("angle", angle).put("power", power).put("fuel", (int) fuel);
    }

    Json describe() {
        return position().put("name", name).put("chassis", profile.ordinal()).put("ready", worker || ready)
                .put("maxHp", profile.hp).put("maxFuel", profile.fuel).put("items", ordinals(items)).put("spent", ordinals(spent))
                .put("shield", shield).put("rerun", rerun).put("calm", calm).put("profiling", profiling).put("bot", worker).put("hp", hp)
                .put("playing", playing).put("alive", alive).put("online", worker || connection != null)
                .put("weapon", runner.ordinal()).put("ammo", ammo.values())
                .put("shots", shots).put("dealt", dealt).put("kills", kills);
    }

    private static List<Integer> ordinals(Collection<Task> items) {
        List<Integer> numbers = new ArrayList<>();
        for (Task item : items) numbers.add(item.ordinal());
        return numbers;
    }
}
