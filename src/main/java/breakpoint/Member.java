package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** 접속한 사람(또는 워커)과 그 상태. */
final class Member {

    final int id;
    final String token;
    String name = "";
    /** 사람이면 null. */
    Worker worker;
    WebServer.Connection connection;
    boolean away;
    /** 자리를 비운 때. 끊긴 것과 화면을 숨긴 것을 똑같이 다룬다. */
    long absentAt;

    /** 화면에 서 있는가. 쓰러진 뒤 잠깐은 서 있지만 살아 있지 않다. */
    boolean playing;
    boolean alive;
    /** 비운 자리로 돌아올 때 쓰던 상태를 그대로 이어 간다. */
    boolean resume;
    long restartAt, guardUntil;

    double x, y, fallSpeed;
    int facing = 1;
    int angle = 48;
    int power = 60;
    int moving;
    boolean grounded;
    /** 다 못 옮긴 소수점 거리. */
    double stride;
    int hp;
    boolean touched;

    Profile profile = Profile.BEETLE;
    Profile nextProfile = profile;
    final List<Task> items = new ArrayList<>();
    List<Task> nextItems = Arrays.asList(Task.RERUN, Task.HOTSWAP);
    final Set<Task> spent = EnumSet.noneOf(Task.class);
    boolean shield;
    /** 다음에 내는 것이 둘레를 멈춰 세운다. */
    boolean armed;
    /** 다음에 내는 것이 몇 번 더 이어진다. */
    boolean rerun;
    int repeats;
    long repeatAt;
    long suspendedUntil, immuneUntil, hopAt;
    /** 이때까지는 남과 자리가 바뀌지 않는다. */
    long settledUntil;
    long calmUntil, profilingUntil;

    Runner runner = Runner.MAIN;
    final long[] readyAt = new long[Runner.values().length];

    int kills, deaths;
    Member foe;
    long foeAt;

    Member(int id, String token) {
        this.id = id;
        this.token = token;
    }

    boolean isAbsent() {
        return worker == null && (connection == null || away);
    }

    /** 새로 시작할 때마다 골라 둔 구성으로 채운다. */
    void reset() {
        profile = nextProfile;
        items.clear();
        items.addAll(nextItems);
        spent.clear();
        hp = profile.hp;
        shield = armed = rerun = false;
        repeats = 0;
        settledUntil = suspendedUntil = immuneUntil = hopAt = 0;
        calmUntil = profilingUntil = 0;
        Arrays.fill(readyAt, 0);
        foe = null;
    }

    /** 몸통 가운데. 닿았는지는 여기서 잰다. */
    double centerX() { return x; }
    double centerY() { return y - 3; }

    /** 조준선이 도는 축. */
    double pivotX() { return x; }
    double pivotY() { return y - 5; }

    /** 자주 보내는 값만 짧은 배열로. */
    List<Object> position() {
        return Arrays.asList(id, x, y, facing, angle, power);
    }

    Json describe(long now) {
        return new Json().put("id", id).put("name", name).put("bot", worker != null)
                .put("x", x).put("y", y).put("facing", facing).put("angle", angle).put("power", power)
                .put("chassis", profile.ordinal()).put("hp", hp).put("maxHp", profile.hp)
                .put("playing", playing).put("alive", alive).put("away", isAbsent())
                .put("guard", guardUntil > now).put("back", (int) Math.max(0, restartAt - now))
                .put("items", ordinals(items)).put("spent", ordinals(spent)).put("shield", shield).put("armed", armed).put("rerun", rerun)
                .put("held", (int) Math.max(0, suspendedUntil - now)).put("hop", (int) Math.max(0, hopAt - now))
                .put("calm", calmUntil > now).put("profiling", profilingUntil > now)
                .put("weapon", runner.ordinal()).put("wait", rests(now)).put("kills", kills).put("deaths", deaths);
    }

    /** 저마다 다시 낼 때까지 남은 밀리초. */
    List<Integer> rests(long now) {
        List<Integer> wait = new ArrayList<>();
        for (long at : readyAt) wait.add((int) Math.max(0, at - now));
        return wait;
    }

    private static List<Integer> ordinals(Collection<Task> items) {
        List<Integer> numbers = new ArrayList<>();
        for (Task item : items) numbers.add(item.ordinal());
        return numbers;
    }
}
