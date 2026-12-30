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

    double x, y;
    /** 바라보는 방향(도). 오른쪽이 0이고 시계 방향으로 커진다. */
    double angle;
    /** 가리키는 곳까지의 거리. */
    int distance = 60;
    /** 가려는 방향. 저마다 -1, 0, 1. */
    int dx, dy;
    /** 누르고 있는가. 다 쉬기 전에 짧게 누른 것은 잠깐 기억해 둔다. */
    boolean trigger;
    long wantedUntil;
    /** 다 못 옮긴 소수점 거리. */
    double stride;
    int hp;
    boolean touched;

    Profile profile = Profile.READER;
    Profile nextProfile = profile;
    final List<Task> items = new ArrayList<>();
    List<Task> nextItems = Arrays.asList(Task.BREAKPOINT, Task.HOTSWAP);
    final Set<Task> spent = EnumSet.noneOf(Task.class);
    /** 방화벽이 아직 받아 줄 수 있는 양. */
    int shield;
    /** 다음에 내는 것이 둘레를 멈춰 세운다. */
    boolean armed;
    long suspendedUntil, immuneUntil, hopAt;
    /** 이때까지는 남과 자리가 바뀌지 않는다. */
    long settledUntil;
    long rerunUntil, hasteUntil, profilingUntil;

    Runner runner = Runner.STREAM;
    /** 무기마다 남은 수. */
    final int[] rounds = new int[Runner.values().length];
    long spareAt;
    /** 라이플을 주웠는가. */
    boolean owned;
    final long[] readyAt = new long[Runner.values().length];

    /** 이번 라운드의 기록과, 지금까지 이긴 라운드. */
    int kills, deaths, wins;
    /** 지금 들고 있는 금. 쓰러지면 모두 떨어뜨린다. */
    int gold;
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
        shield = 0;
        armed = trigger = false;
        wantedUntil = 0;
        settledUntil = suspendedUntil = immuneUntil = hopAt = 0;
        rerunUntil = hasteUntil = profilingUntil = 0;
        Arrays.fill(readyAt, 0);
        for (Runner each : Runner.values()) rounds[each.ordinal()] = each.start;
        owned = false;
        if (runner == Runner.POINTER) runner = Runner.STREAM;
        foe = null;
    }

    /** 자주 보내는 값만 짧은 배열로. */
    List<Object> position() {
        return Arrays.asList(id, x, y, (int) Math.round(angle));
    }

    Json describe(long now) {
        return new Json().put("id", id).put("name", name).put("bot", worker != null)
                .put("x", x).put("y", y).put("angle", (int) Math.round(angle))
                .put("chassis", profile.ordinal()).put("hp", hp).put("maxHp", profile.hp)
                .put("playing", playing).put("alive", alive).put("away", isAbsent())
                .put("guard", guardUntil > now).put("back", (int) Math.max(0, restartAt - now))
                .put("items", ordinals(items)).put("spent", ordinals(spent)).put("shield", shield).put("armed", armed)
                .put("held", (int) Math.max(0, suspendedUntil - now)).put("hop", (int) Math.max(0, hopAt - now))
                .put("rerun", (int) Math.max(0, rerunUntil - now)).put("haste", (int) Math.max(0, hasteUntil - now))
                .put("profiling", (int) Math.max(0, profilingUntil - now))
                .put("weapon", runner.ordinal()).put("wait", rests(now)).put("rounds", loads()).put("kills", kills).put("deaths", deaths).put("gold", gold).put("wins", wins);
    }

    /** 저마다 다시 낼 때까지 남은 밀리초. */
    List<Integer> rests(long now) {
        List<Integer> wait = new ArrayList<>();
        for (long at : readyAt) wait.add((int) Math.max(0, at - now));
        return wait;
    }

    List<Integer> loads() {
        List<Integer> left = new ArrayList<>();
        for (int each : rounds) left.add(each);
        return left;
    }

    /** 가장 많이 들 수 있는 데까지만 더한다. 이미 가득하면 false. */
    boolean load(Runner kind, int count) {
        int at = kind.ordinal(), had = rounds[at];
        rounds[at] = Math.min(kind.most, had + count);
        return rounds[at] > had;
    }

    private static List<Integer> ordinals(Collection<Task> items) {
        List<Integer> numbers = new ArrayList<>();
        for (Task item : items) numbers.add(item.ordinal());
        return numbers;
    }
}
