package breakpoint;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * 세션 하나. 순서와 상태 변화를 여기서만 정한다.
 * 모든 일은 SessionRegistry의 스레드 하나에서 차례로 처리한다.
 */
final class SessionService {

    enum Phase { LOBBY, AIMING, RESOLVING }

    static final int MAX_MEMBERS = 8;
    static final int TURN_MILLIS = 30_000;
    static final int RETURN_MILLIS = 8_000;
    static final int FORCE_MILLIS = 10_000;

    final int id;
    private final List<Member> members = new ArrayList<>();
    private final Random random = new Random();
    private final Worker worker = new Worker();
    private final Environment environment = new Environment(random, System.getProperty("weather", ""));

    private Phase phase = Phase.LOBBY;
    private int round = random.nextInt(Document.BRANCHES.length);
    private Document document = new Document(round, random.nextInt(1 << 20));
    private Member active;
    private int nextId = 1;
    private long deadline;
    private long warnedAt;

    SessionService(int id) {
        this.id = id;
    }

    boolean isEmpty() {
        return members.isEmpty();
    }

    Json summary() {
        long people = members.stream().filter(p -> !p.worker).count();
        return new Json().put("id", id).put("people", (int) people).put("tanks", members.size())
                .put("branch", document.branch).put("busy", phase != Phase.LOBBY)
                .put("owner", members.stream().filter(p -> !p.worker).min((a, b) -> a.id - b.id).map(p -> p.name).orElse(""));
    }

    // ---------------------------------------------------------------- 접속

    void join(WebServer.Connection connection, String token, String name) {
        Member member = find(token);
        if (member != null && member.connection == null) {
            log("info", member.name + " 다시 접속");
        } else {
            member = new Member(nextId++, token);
            member.name = unique(name);
            member.reset();
            members.add(member);
            log("info", member.name + " 접속");
        }
        member.connection = connection;
        connection.member = member;
        connection.session = this;
        if (phase == Phase.LOBBY && !member.playing) place(member);
        connection.send(Json.of("welcome").put("id", member.id).put("room", id));
        connection.send(terrainMessage());
        broadcastRoom();
    }

    void leave(WebServer.Connection connection) {
        Member member = connection.member;
        if (member == null || member.connection != connection) return;
        member.connection = null;
        member.moving = 0;
        member.lostAt = System.currentTimeMillis();
        log("warn", member.name + " 연결 끊김");
        broadcastRoom();
    }

    private void dropLostPlayers(long now) {
        for (Member p : new ArrayList<>(members)) {
            if (p.worker || p.connection != null || phase == Phase.RESOLVING) continue;
            if (now - p.lostAt < RETURN_MILLIS) continue;
            members.remove(p);
            broadcast(Json.of("left").put("id", p.id).put("name", p.name));
            log("warn", p.name + " 나감");
            boolean wasActive = p == active;
            p.alive = false;
            if (phase == Phase.AIMING && (wasActive || survivors().size() <= 1)) nextTurn(now);
            else broadcastRoom();
        }
        if (members.stream().allMatch(p -> p.worker) && !members.isEmpty()) {
            members.clear();
            active = null;
            phase = Phase.LOBBY;
        }
    }

    // ---------------------------------------------------------------- 명령

    void command(Member member, String verb, String rest) {
        switch (verb) {
            case "move":   member.moving = Integer.signum(number(rest, 0)); break;
            case "aim":    aim(member, rest); break;
            case "weapon": choose(member, number(rest, 0)); break;
            case "fire":   launch(member, rest); break;
            case "item":   useItem(member, number(rest, -1)); break;
            case "loadout": equip(member, rest, true); break;
            case "draft":  equip(member, rest, false); break;
            case "start":  askStart(member); break;
            case "bot":    addBot(); break;
            case "chat":   chat(member, rest); break;
            default:       break;
        }
    }

    private boolean canDrive(Member member) {
        return member.playing && member.alive && (phase == Phase.LOBBY || phase == Phase.AIMING && member == active);
    }

    private void aim(Member member, String rest) {
        if (!canDrive(member)) return;
        String[] part = rest.split(" ");
        member.angle = clamp(number(part[0], member.angle), 5, 89);
        member.power = clamp(number(part[part.length - 1], member.power), 0, 100);
        broadcast(member.position());
    }

    private void choose(Member member, int index) {
        Runner runner = Runner.values()[clamp(index, 0, Runner.values().length - 1)];
        if (!canDrive(member) || member.ammo.get(runner) == 0) return;
        member.runner = runner;
        broadcastRoom();
    }

    private void chat(Member member, String text) {
        String line = text.trim();
        if (line.isEmpty()) return;
        line = line.substring(0, Math.min(line.length(), 120));
        broadcast(Json.of("chat").put("id", member.id).put("name", member.name).put("text", line));
    }

    private void addBot() {
        if (phase != Phase.LOBBY || members.size() >= MAX_MEMBERS) return;
        Member worker = new Member(nextId++, "");
        worker.worker = true;
        worker.name = unique("worker-1");
        worker.profile = Profile.values()[random.nextInt(Profile.values().length)];
        worker.items.clear();
        while (worker.items.size() < Task.SLOTS) {
            Task item = Task.values()[random.nextInt(Task.values().length)];
            if (item != Task.PROFILER && !worker.items.contains(item)) worker.items.add(item);
        }
        members.add(worker);
        place(worker);
        log("info", worker.name + " started");
        broadcastRoom();
    }

    // ---------------------------------------------------------------- 고르기와 아이템

    /** 실행 구성 하나와 작업 둘. 고르는 중에도 받아 두고, 정하면 준비 상태가 된다. */
    private void equip(Member member, String rest, boolean done) {
        if (phase != Phase.LOBBY) return;
        String[] part = rest.trim().split(" ");
        member.profile = Profile.values()[clamp(number(part[0], 0), 0, Profile.values().length - 1)];
        member.items.clear();
        for (int i = 1; i < part.length && member.items.size() < Task.SLOTS; i++) {
            Task item = Task.values()[clamp(number(part[i], 0), 0, Task.values().length - 1)];
            if (!member.items.contains(item)) member.items.add(item);
        }
        member.ready = done;
        if (member.playing && member.alive) {
            member.hp = member.profile.hp;
            member.fuel = member.profile.fuel;
        }
        broadcastRoom();
    }

    private void useItem(Member member, int slot) {
        if (phase != Phase.AIMING || member != active || slot < 0 || slot >= member.items.size()) return;
        Task item = member.items.get(slot);
        boolean useless = item == Task.HOTSWAP && member.hp >= member.profile.hp;
        if (useless || member.spent.contains(item)) return;
        apply(member, item);
        broadcastRoom();
    }

    private void apply(Member member, Task item) {
        member.spent.add(item);
        switch (item) {
            case RERUN:    member.rerun = true; break;
            case HOTSWAP:  member.hp = Math.min(member.profile.hp, member.hp + Task.REPAIR); break;
            case OVERRIDE: member.calm = true; break;
            case FIREWALL: member.shield = true; break;
            case PROFILER: member.profiling = true; break;
            case MOVE:     relocate(member); break;
            default:       break;
        }
        log("info", member.name + " " + item.title);
        broadcast(Json.of("item").put("id", member.id).put("item", item.ordinal())
                .put("x", member.x).put("y", member.y));
    }

    /** 발 디딜 땅이 있고 남과 겹치지 않는 자리로 옮긴다. 못 찾으면 그대로 둔다. */
    private void relocate(Member member) {
        for (int attempt = 0; attempt < 60; attempt++) {
            List<Integer> spots = document.openings();
            if (spots.isEmpty()) return;
            int x = spots.get(random.nextInt(spots.size()));
            boolean open = Math.abs(x - member.x) > 80;
            for (Member p : members) open &= p == member || !p.playing || !p.alive || Math.abs(p.x - x) > 34;
            if (!open) continue;
            stand(member, x);
            return;
        }
    }

    // ---------------------------------------------------------------- 한 판

    /** 아직 고르는 사람이 있으면 한 번 알려 주고, 10초 안에 다시 누르면 그대로 시작한다. */
    private void askStart(Member asker) {
        if (phase != Phase.LOBBY) return;
        asker.ready = true;
        List<String> busy = new ArrayList<>();
        for (Member p : members) {
            if (!p.worker && p.connection != null && !p.ready) busy.add(p.name);
        }
        long now = System.currentTimeMillis();
        if (!busy.isEmpty() && now - warnedAt > FORCE_MILLIS) {
            warnedAt = now;
            log("error", "아직 고르는 중: " + String.join(", ", busy) + ". 다시 누르면 그대로 시작");
            broadcastRoom();
            return;
        }
        warnedAt = 0;
        startRound();
    }

    private void startRound() {
        if (phase != Phase.LOBBY) return;
        List<Member> ready = new ArrayList<>();
        for (Member p : members) {
            p.playing = false;
            if ((p.worker || p.connection != null) && ready.size() < MAX_MEMBERS) ready.add(p);
        }
        if (ready.size() < 2) {
            for (Member p : ready) p.playing = true;
            log("error", "두 명부터 시작할 수 있음. 벌레 아이콘으로 연습 상대를 부를 수 있음");
            return;
        }
        document = new Document(++round % Document.BRANCHES.length, random.nextInt(1 << 20));
        Collections.shuffle(ready, random);
        List<Integer> spots = document.openings();
        double gap = spots.size() / (double) ready.size();
        for (int i = 0; i < ready.size(); i++) {
            Member p = ready.get(i);
            p.reset();
            p.playing = true;
            stand(p, spots.get((int) (gap * (i + .5) + (random.nextDouble() - .5) * gap * .4)));
            p.facing = p.x < Document.W / 2.0 ? 1 : -1;
        }
        Collections.shuffle(members, random);
        active = null;
        environment.reset();
        phase = Phase.AIMING;
        broadcast(terrainMessage());
        broadcast(Json.of("start").put("branch", document.branch));
        log("info", "checked out " + document.branch + ", members=" + ready.size());
        nextTurn(System.currentTimeMillis());
    }

    private void nextTurn(long now) {
        List<Member> alive = survivors();
        if (active != null) active.endTurn();
        if (alive.size() <= 1) {
            finish(alive.isEmpty() ? null : alive.get(0));
            return;
        }
        int from = members.indexOf(active);
        do {
            from = (from + 1) % members.size();
        } while (!members.get(from).playing || !members.get(from).alive);
        active = members.get(from);
        active.fuel = active.profile.fuel;
        active.moving = 0;
        if (active.ammo.get(active.runner) == 0) active.runner = Runner.MAIN;
        boolean changed = environment.nextTurn();
        if (changed) broadcast(Json.of("weather").put("kind", environment.kind.name()));
        beginAim(now);
    }

    /** 같은 사람이 한 번 더 쏠 때도 여기부터 다시 한다. */
    private void beginAim(long now) {
        phase = Phase.AIMING;
        deadline = now + TURN_MILLIS;
        if (active.worker) {
            Task item = worker.pickItem(active);
            if (item != null) apply(active, item);
            worker.think(active, members, document, environment, now);
        }
        broadcastRoom();
    }

    private void afterShot(long now) {
        if (active != null && active.alive && active.rerun && survivors().size() > 1) {
            active.rerun = false;
            log("info", active.name + " Rerun, 한 번 더");
            beginAim(now);
        } else {
            nextTurn(now);
        }
    }

    private void launch(Member member, String rest) {
        if (phase != Phase.AIMING || member != active) return;
        aim(member, rest);
        if (member.power < 3) return;
        Runner runner = member.runner;
        if (runner.ammo > 0) member.ammo.merge(runner, -1, Integer::sum);
        member.shots++;
        member.moving = 0;
        Json message = Json.of("shot").put("id", member.id).put("weapon", runner.ordinal())
                .put("x", member.pivotX()).put("y", member.pivotY());
        PathResolver.Resolution result = new PathResolver(document, members, environment).launch(member);
        List<Json> traces = new ArrayList<>();
        for (PathResolver.Trace trace : result.traces) {
            traces.add(new Json().put("born", trace.born).put("path", trace.path));
        }
        broadcast(message.put("shells", traces).put("events", result.events).put("last", result.lastTick));
        phase = Phase.RESOLVING;
        deadline = System.currentTimeMillis() + result.lastTick * 1000L / 60 + 2300;
    }

    private void finish(Member winner) {
        phase = Phase.LOBBY;
        active = null;
        List<Json> rows = new ArrayList<>();
        for (Member p : members) {
            if (p.playing) rows.add(p.describe());
        }
        broadcast(Json.of("result").put("winner", winner == null ? 0 : winner.id)
                .put("name", winner == null ? "" : winner.name).put("rows", rows));
        broadcastRoom();
    }

    // ---------------------------------------------------------------- 시계

    void tick() {
        long now = System.currentTimeMillis();
        dropLostPlayers(now);
        for (Member p : members) {
            if (canDrive(p)) drive(p);
        }
        if (phase == Phase.AIMING && active.worker) {
            int angle = active.angle, power = active.power;
            boolean ready = worker.aim(active, now);
            if (angle != active.angle || power != active.power) broadcast(active.position());
            if (ready) launch(active, active.angle + " " + active.power);
        }
        if (phase == Phase.AIMING && now > deadline) {
            log("warn", active.name + " 시간 초과");
            nextTurn(now);
        } else if (phase == Phase.RESOLVING && now > deadline) {
            afterShot(now);
        }
    }

    private void drive(Member p) {
        double x = p.x, y = p.y;
        int facing = p.facing;
        if (p.moving != 0 && p.fallSpeed == 0 && p.fuel > 0) {
            p.facing = p.moving;
            walk(p, clamp((int) p.x + p.moving, 4, Document.W - 5));
        }
        int floor = document.footing((int) p.x, (int) p.y - 2);
        if (floor > p.y + 2) {
            p.fallSpeed = Math.min(6, p.fallSpeed + .5);
            p.y = Math.min(floor, p.y + p.fallSpeed);
        } else {
            p.y = floor;
            p.fallSpeed = 0;
        }
        if (x != p.x || y != p.y || facing != p.facing) broadcast(p.position());
        if (p.y > Document.H + 40) {
            if (phase == Phase.LOBBY) {
                place(p);
                broadcast(p.position());
            } else {
                p.hp = 0;
                p.alive = false;
                log("error", p.name + " out of range");
                nextTurn(System.currentTimeMillis());
            }
        }
    }

    /** 글자 한 줄 높이까지는 기어오른다. 오르면 연료가 더 든다. */
    private void walk(Member p, int next) {
        int step = document.footing(next, (int) p.y - Document.CELL_H - 1);
        boolean wall = step < p.y - Document.CELL_H || document.solid(next, step - 3);
        if (wall || next == (int) p.x) return;
        p.x = next;
        boolean climb = step < p.y - 2;
        if (climb) p.y = step;
        if (phase == Phase.AIMING) p.fuel = Math.max(0, p.fuel - environment.fuelCost() * (climb ? 4 : 1));
    }

    // ---------------------------------------------------------------- 도우미

    /** 대기 중에 들어온 사람을 가장 넓은 빈자리에 세운다. */
    private void place(Member member) {
        long standing = members.stream().filter(p -> p.playing && p != member).count();
        if (standing >= MAX_MEMBERS) return;
        double bestX = Document.W / 2.0, bestGap = -1000;
        for (int x : document.openings()) {
            double gap = 160;
            for (Member p : members) {
                if (p != member && p.playing) gap = Math.min(gap, Math.abs(p.x - x));
            }
            gap -= Math.abs(x - Document.W / 2.0) * .1;
            if (gap > bestGap) {
                bestGap = gap;
                bestX = x;
            }
        }
        member.reset();
        member.playing = true;
        stand(member, bestX);
    }

    private void stand(Member p, double x) {
        p.x = clamp((int) x, 4, Document.W - 5);
        p.y = document.footing((int) p.x, 0);
        p.fallSpeed = 0;
    }

    private List<Member> survivors() {
        List<Member> alive = new ArrayList<>();
        for (Member p : members) {
            if (p.playing && p.alive) alive.add(p);
        }
        return alive;
    }

    private Member find(String token) {
        for (Member p : members) {
            if (!p.worker && p.token.equals(token)) return p;
        }
        return null;
    }

    private String unique(String wanted) {
        String base = wanted.trim().isEmpty() ? "guest" : wanted.trim();
        base = base.substring(0, Math.min(12, base.length()));
        String name = base;
        for (int n = 2; taken(name); n++) {
            name = base.matches("worker-\\d+") ? "worker-" + n : base + "-" + n;
        }
        return name;
    }

    private boolean taken(String name) {
        return members.stream().anyMatch(p -> name.equals(p.name));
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

    private Json terrainMessage() {
        return Json.of("terrain").put("firstLine", document.firstLine)
                .put("branch", document.branch).put("rows", document.rows()).put("notes", document.notes());
    }

    private void broadcastRoom() {
        List<Json> list = new ArrayList<>();
        for (Member p : members) list.add(p.describe());
        broadcast(Json.of("room").put("phase", phase.name()).put("active", active == null ? 0 : active.id)
                .put("wind", phase == Phase.LOBBY ? 0 : environment.wind)
                .put("weather", phase == Phase.LOBBY ? "CLEAR" : environment.kind.name())
                .put("eyeX", environment.eyeX).put("eyeY", environment.eyeY).put("left", Math.max(0, deadline - System.currentTimeMillis()))
                .put("players", list));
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
}
