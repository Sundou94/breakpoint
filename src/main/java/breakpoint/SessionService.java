package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * 하나뿐인 세션. 들어온 사람은 바로 참여하고, 상태는 여기서만 바뀐다.
 * 모든 일은 스레드 하나에서 차례로 처리하므로 잠금이 필요 없다.
 */
final class SessionService {

    static final int TICK_MILLIS = 33;
    static final int MAX_ACTIVE = 16;
    static final int RESTART_MILLIS = 3_000;
    static final int GUARD_MILLIS = 3_000;
    static final int DETACH_MILLIS = 1_000;
    static final int KEEP_MILLIS = 600_000;
    static final int SHIFT_MILLIS = 14_000;
    static final int CREDIT_MILLIS = 8_000;
    static final int HOP_MILLIS = 3_000;
    /** 워커 수. 처음에는 없고, 부를 때마다 다음 값으로 넘어간다. */
    static final int[] POOL = {0, 1, 3};

    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private final Random random = new Random();
    private final List<Member> members = new ArrayList<>();
    private final Document document = new Document(random.nextInt(Document.BRANCHES.length), random.nextInt(1 << 20));
    private final PathResolver resolver = new PathResolver(document, members);
    private final Environment environment = new Environment(random, System.getProperty("weather", ""));

    private int pool;
    private int nextId = 1;
    private long shiftAt;
    private boolean dirty;

    void start() {
        loop.scheduleAtFixedRate(guard(() -> tick(System.currentTimeMillis())), TICK_MILLIS, TICK_MILLIS, TimeUnit.MILLISECONDS);
    }

    void submit(Runnable work) {
        loop.execute(guard(work));
    }

    private static Runnable guard(Runnable work) {
        return () -> {
            try {
                work.run();
            } catch (RuntimeException broken) {
                broken.printStackTrace();
            }
        };
    }

    // ---------------------------------------------------------------- 접속

    /** 같은 토큰으로 돌아오면 이름과 점수를 이어 간다. */
    void join(WebServer.Connection connection, String token, String setup, String name) {
        long now = System.currentTimeMillis();
        Member member = find(token);
        if (member == null) {
            member = new Member(nextId++, token);
            members.add(member);
            member.name = unique(name, member);
            equip(member, setup);
        } else if (member.connection != null) {
            member.connection.close();
        }
        member.connection = connection;
        member.away = false;
        connection.member = member;
        connection.send(Json.of("welcome").put("id", member.id));
        connection.send(document.describe());
        connection.send(environment.air.describe());
        for (PathResolver.Trace trace : resolver.traces) connection.send(trace.describe());
        log("info", member.name + " connected");
        if (!member.playing && now >= member.restartAt) attach(member, now);
        dirty = true;
    }

    void leave(WebServer.Connection connection) {
        Member member = connection.member;
        if (member == null || member.connection != connection) return;
        member.connection = null;
        member.moving = 0;
        member.absentAt = System.currentTimeMillis();
        log("info", member.name + " disconnected");
        dirty = true;
    }

    // ---------------------------------------------------------------- 명령

    void command(Member member, String verb, String rest) {
        long now = System.currentTimeMillis();
        switch (verb) {
            case "jump":   jump(member, now); break;
            case "hop":    hop(member, Integer.signum(number(rest, 0)), now); break;
            case "move":   member.moving = Integer.signum(number(rest, 0)); break;
            case "aim":    aim(member, rest); break;
            case "weapon": member.runner = Runner.values()[clamp(number(rest, 0), 0, Runner.values().length - 1)]; dirty = true; break;
            case "fire":   aim(member, rest); launch(member, now); break;
            case "item":   useItem(member, number(rest, -1), now); break;
            case "setup":  configure(member, rest, now); break;
            case "away":   leaveDesk(member, number(rest, 0) == 1, now); break;
            case "pool":   resize(); break;
            case "chat":   chat(member, rest); break;
            default:       break;
        }
    }

    private void aim(Member member, String rest) {
        if (!member.alive) return;
        String[] part = rest.split(" ");
        member.angle = clamp(number(part[0], member.angle), 5, 89);
        member.power = clamp(number(part[part.length - 1], member.power), 0, 100);
        member.touched = true;
    }

    private void launch(Member member, long now) {
        int kind = member.runner.ordinal();
        if (!member.alive || now < member.suspendedUntil || member.power < 3 || now < member.readyAt[kind]) return;
        for (int i = 0; i < member.readyAt.length; i++) member.readyAt[i] = Math.max(member.readyAt[i], now + Runner.GAP);
        member.readyAt[kind] = now + member.runner.rest;
        dirty |= member.guardUntil > now || member.armed || member.rerun;
        member.guardUntil = 0;
        if (member.rerun && member.runner != Runner.REBASE) {
            member.rerun = false;
            member.repeats = Task.REPEATS;
            member.repeatAt = now + Task.REPEAT_MILLIS;
        }
        resolver.launch(member, environment.air);
        // 자주 있는 일이라 명단 전체 대신 낸 사람에게만 알린다.
        if (member.connection != null) member.connection.send(Json.of("rest").put("wait", member.rests(now)));
    }

    private void useItem(Member member, int slot, long now) {
        if (!member.alive || now < member.suspendedUntil || slot < 0 || slot >= member.items.size()) return;
        Task item = member.items.get(slot);
        if (member.spent.contains(item) || item == Task.HOTSWAP && member.hp >= member.profile.hp) return;
        member.spent.add(item);
        switch (item) {
            case RERUN:    member.rerun = true; break;
            case HOTSWAP:  member.hp = Math.min(member.profile.hp, member.hp + Task.REPAIR); break;
            case OVERRIDE: member.calmUntil = now + Task.LASTS_MILLIS; break;
            case FIREWALL: member.shield = true; break;
            case PROFILER: member.profilingUntil = now + Task.LASTS_MILLIS; break;
            case MOVE:     stand(member, opening(member)); break;
            case BREAKPOINT: member.armed = true; break;
            default:       break;
        }
        broadcast(Json.of("item").put("id", member.id).put("item", item.ordinal()).put("x", member.x).put("y", member.y));
        dirty = true;
    }

    /** 이름은 바로 바뀌고, 구성은 아직 아무 일도 없었다면 바로, 아니면 다음 시작부터 듣는다. */
    private void configure(Member member, String rest, long now) {
        String[] part = rest.split(" ", 2);
        equip(member, part[0]);
        if (part.length > 1 && !part[1].trim().isEmpty()) member.name = unique(part[1], member);
        boolean fresh = member.hp >= member.profile.hp && member.spent.isEmpty();
        if (member.alive && fresh || member.resume && fresh) member.reset();
        dirty = true;
    }

    /** "구성,작업,작업". 모르는 값은 가까운 값으로 고친다. */
    private static void equip(Member member, String setup) {
        String[] part = setup.split(",");
        member.nextProfile = Profile.values()[clamp(number(part[0], 0), 0, Profile.values().length - 1)];
        List<Task> items = new ArrayList<>();
        for (int i = 1; i < part.length && items.size() < Task.SLOTS; i++) {
            Task item = Task.values()[clamp(number(part[i], 0), 0, Task.values().length - 1)];
            if (!items.contains(item)) items.add(item);
        }
        member.nextItems = items;
    }

    private void leaveDesk(Member member, boolean away, long now) {
        if (away == member.away) return;
        member.away = away;
        member.moving = 0;
        member.absentAt = now;
        dirty = true;
    }

    private void resize() {
        pool = (pool + 1) % POOL.length;
        log("info", "worker pool size = " + POOL[pool]);
    }

    private void chat(Member member, String text) {
        String line = text.trim();
        if (line.isEmpty()) return;
        line = line.substring(0, Math.min(line.length(), 120));
        broadcast(Json.of("chat").put("id", member.id).put("name", member.name).put("text", line));
    }

    // ---------------------------------------------------------------- 시계

    private void tick(long now) {
        members.removeIf(p -> p.worker == null && p.connection == null && !p.playing && now - p.absentAt > KEEP_MILLIS);
        if (members.stream().noneMatch(p -> p.connection != null)) {
            rest();
            return;
        }
        fillPool();
        for (Member p : new ArrayList<>(members)) {
            if (p.alive) act(p, now);
            else if (now >= p.restartAt) restart(p, now);
        }
        for (int i = 0; i < 2; i++) resolver.step(now);
        for (Member p : members) {
            if (p.alive && p.hp <= 0) terminate(p, now);
        }
        if (now > shiftAt) {
            shiftAt = now + SHIFT_MILLIS;
            environment.shift();
            broadcast(environment.air.describe());
        }
        flush(now);
    }

    /** 아무도 없으면 멈춰 두고, 불러 둔 워커도 돌려보낸다. */
    private void rest() {
        pool = 0;
        members.removeIf(p -> p.worker != null);
        for (Member p : members) p.playing = p.alive = false;
        resolver.traces.clear();
        resolver.events.clear();
    }

    private void fillPool() {
        long workers = members.stream().filter(p -> p.worker != null).count();
        int wanted = POOL[pool];
        if (workers < wanted) {
            Member member = new Member(nextId++, "");
            member.worker = new Worker();
            member.name = unique("worker-1", member);
            member.nextProfile = Profile.values()[random.nextInt(Profile.values().length)];
            members.add(member);
            dirty = true;
        } else if (workers > wanted) {
            members.remove(members.stream().filter(p -> p.worker != null).reduce((a, b) -> b).orElse(null));
            dirty = true;
        }
    }

    private void act(Member p, long now) {
        if (p.isAbsent() && now - p.absentAt > DETACH_MILLIS) {
            p.alive = p.playing = false;
            p.resume = true;
            p.restartAt = now;
            dirty = true;
            return;
        }
        if (now < p.suspendedUntil) return;
        if (p.suspendedUntil != 0) {
            p.suspendedUntil = 0;
            dirty = true;
        }
        if (p.repeats > 0 && now >= p.repeatAt) {
            p.repeats--;
            p.repeatAt = now + Task.REPEAT_MILLIS;
            resolver.launch(p, environment.air);
        }
        if (p.worker != null) {
            if (p.hp < p.profile.hp * .45) useItem(p, p.items.indexOf(Task.HOTSWAP), now);
            int whim = p.worker.whim(now);
            if (whim == 2) jump(p, now);
            else if (whim != 0) hop(p, whim, now);
            if (p.worker.step(p, members, resolver, environment.air, now)) launch(p, now);
        }
        drive(p, now);
    }

    private void restart(Member p, long now) {
        if (p.playing) {
            p.playing = false;
            dirty = true;
        }
        if (!p.isAbsent()) attach(p, now);
    }

    /** 자리가 꽉 찼으면 다음 틱에 다시 해 본다. */
    private void attach(Member p, long now) {
        if (members.stream().filter(each -> each.playing).count() >= MAX_ACTIVE) return;
        if (!p.resume) p.reset();
        p.resume = false;
        stand(p, opening(p));
        p.facing = p.x < Document.W / 2.0 ? 1 : -1;
        p.playing = p.alive = true;
        p.moving = 0;
        p.guardUntil = now + GUARD_MILLIS;
        if (p.worker != null) p.worker.forget();
        broadcast(Json.of("spawn").put("id", p.id).put("x", p.x).put("y", p.y));
        dirty = true;
    }

    private void terminate(Member p, long now) {
        Member by = p.foe != null && now - p.foeAt < CREDIT_MILLIS ? p.foe : null;
        p.hp = 0;
        p.alive = false;
        p.playing = true;
        p.moving = 0;
        p.repeats = 0;
        p.deaths++;
        p.foe = null;
        p.restartAt = now + RESTART_MILLIS;
        if (by != null) by.kills++;
        resolver.events.add(Json.of("kill").put("id", p.id).put("name", p.name).put("by", by == null ? 0 : by.id).put("who", by == null ? "" : by.name));
        dirty = true;
    }

    // ---------------------------------------------------------------- 이동

    private void jump(Member p, long now) {
        if (!p.alive || !p.grounded || now < p.suspendedUntil) return;
        p.fallSpeed = -p.profile.lift;
        p.grounded = false;
    }

    /** 위나 아래에 있는 북마크 줄로 옮긴다. 그 줄에 설 자리가 없으면 다음 북마크를 본다. */
    private void hop(Member p, int way, long now) {
        if (!p.alive || way == 0 || now < p.hopAt || now < p.suspendedUntil) return;
        for (int row : document.marksFrom((int) Math.floor(p.y / Document.CELL_H), way)) {
            int x = document.perch(row, (int) p.x);
            if (x < 0) continue;
            stand(p, new int[] {x, row * Document.CELL_H + Document.INSET});
            p.hopAt = now + HOP_MILLIS;
            broadcast(Json.of("hop").put("id", p.id).put("x", p.x).put("y", p.y));
            dirty = true;
            return;
        }
    }

    private void drive(Member p, long now) {
        double x = p.x, y = p.y;
        int facing = p.facing;
        if (p.moving != 0) {
            p.facing = p.moving;
            for (p.stride += p.profile.speed; p.stride >= 1; p.stride--) walk(p, clamp((int) p.x + p.moving, 4, Document.W - 5));
        }
        if (p.fallSpeed < 0) {
            // 오르는 동안에는 글자를 뚫고 지나간다. 내려올 때 윗면에 선다.
            p.y += p.fallSpeed;
            p.fallSpeed += .5;
        } else {
            int floor = document.footing((int) p.x, (int) p.y - 2);
            p.grounded = floor <= p.y + 2;
            p.fallSpeed = p.grounded ? 0 : Math.min(6, p.fallSpeed + .5);
            p.y = p.grounded ? floor : Math.min(floor, p.y + p.fallSpeed);
        }
        if (x != p.x || y != p.y || facing != p.facing) p.touched = true;
        if (p.y > Document.H + 40) terminate(p, now);
    }

    /** 땅에서는 한 줄 높이까지 기어오르고, 공중에서는 글자에 막힌다. */
    private void walk(Member p, int next) {
        int y = (int) p.y;
        boolean inside = document.solid((int) p.x, y - 4), wall = document.solid(next, y - 4);
        if (!p.grounded) {
            if (!inside && !wall) p.x = next;
            return;
        }
        int step = wall ? document.footing(next, y - Document.CELL_H - 1) : y;
        if (wall && step > y - Document.CELL_H + 1) return;
        p.x = next;
        p.y = step;
    }

    private void stand(Member p, int[] spot) {
        p.x = spot[0];
        p.y = spot[1];
        p.fallSpeed = 0;
        p.grounded = true;
        p.touched = true;
    }

    /** 몇 군데 골라 보고 남과 알맞게 떨어진 곳을 쓴다. 너무 멀면 서로 찾아다니기만 하게 된다. */
    private int[] opening(Member member) {
        int[] best = document.opening();
        double bestGap = -Document.W;
        for (int i = 0; i < 12; i++) {
            int[] spot = document.opening();
            double gap = Document.W;
            for (Member p : members) {
                if (p != member && p.alive) gap = Math.min(gap, Math.hypot(p.x - spot[0], p.y - spot[1]));
            }
            gap = -Math.abs(gap - 150);
            if (gap <= bestGap) continue;
            bestGap = gap;
            best = spot;
        }
        return best;
    }

    // ---------------------------------------------------------------- 알리기

    /** 한 틱 동안 생긴 일을 모아서 보낸다. 순서가 같으므로 모두의 화면이 같다. */
    private void flush(long now) {
        for (Json event : resolver.events) broadcast(event);
        resolver.events.clear();
        List<Object> typed = document.restore(now, members), moved = new ArrayList<>();
        for (Member p : members) {
            if (p.touched && p.playing) moved.add(p.position());
            p.touched = false;
        }
        if (!typed.isEmpty() || !moved.isEmpty()) broadcast(Json.of("tick").put("moved", moved).put("typed", typed));
        if (!dirty) return;
        dirty = false;
        List<Json> list = new ArrayList<>();
        for (Member p : members) {
            if (p.worker != null || p.connection != null || p.playing) list.add(p.describe(now));
        }
        broadcast(Json.of("roster").put("members", list));
    }

    private void log(String level, String text) {
        broadcast(Json.of("log").put("level", level).put("text", text));
    }

    private void broadcast(Json message) {
        String text = message.toString();
        for (Member p : members) {
            if (p.connection != null) p.connection.send(text);
        }
    }

    // ---------------------------------------------------------------- 도우미

    private Member find(String token) {
        for (Member p : members) {
            if (p.worker == null && p.token.equals(token)) return p;
        }
        return null;
    }

    private String unique(String wanted, Member self) {
        String base = wanted.trim().isEmpty() ? "guest" : wanted.trim();
        base = base.substring(0, Math.min(12, base.length()));
        String name = base;
        for (int n = 2; taken(name, self); n++) {
            name = base.matches("worker-\\d+") ? "worker-" + n : base + "-" + n;
        }
        return name;
    }

    private boolean taken(String name, Member self) {
        return members.stream().anyMatch(p -> p != self && name.equals(p.name));
    }

    static int number(String text, int fallback) {
        try {
            return Integer.parseInt(text.trim());
        } catch (NumberFormatException notANumber) {
            return fallback;
        }
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
