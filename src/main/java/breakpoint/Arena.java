package breakpoint;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * 방 하나. 차례, 날씨, 승패를 여기서만 정한다.
 * 모든 일은 Rooms의 스레드 하나에서 차례로 처리한다.
 */
final class Arena {

    enum Phase { LOBBY, AIMING, RESOLVING }

    static final int MAX_TANKS = 8;
    static final int TURN_MILLIS = 30_000;
    static final int RETURN_MILLIS = 8_000;
    static final int FORCE_MILLIS = 10_000;

    final int id;
    private final List<Player> players = new ArrayList<>();
    private final Random random = new Random();
    private final Bot bot = new Bot();
    private final Weather weather = new Weather(random, System.getProperty("weather", ""));

    private Phase phase = Phase.LOBBY;
    private int round = random.nextInt(Terrain.BRANCHES.length);
    private Terrain terrain = new Terrain(round, random.nextInt(1 << 20));
    private Player active;
    private int nextId = 1;
    private long deadline;
    private long warnedAt;

    Arena(int id) {
        this.id = id;
    }

    boolean isEmpty() {
        return players.isEmpty();
    }

    Json summary() {
        long people = players.stream().filter(p -> !p.bot).count();
        return new Json().put("id", id).put("people", (int) people).put("tanks", players.size())
                .put("branch", terrain.branch).put("busy", phase != Phase.LOBBY)
                .put("owner", players.stream().filter(p -> !p.bot).min((a, b) -> a.id - b.id).map(p -> p.name).orElse(""));
    }

    // ---------------------------------------------------------------- 접속

    void join(WebServer.Connection connection, String token, String name) {
        Player player = find(token);
        if (player != null && player.connection == null) {
            log("info", player.name + " 다시 접속");
        } else {
            player = new Player(nextId++, token);
            player.name = unique(name);
            player.reset();
            players.add(player);
            log("info", player.name + " 접속");
        }
        player.connection = connection;
        connection.player = player;
        connection.arena = this;
        if (phase == Phase.LOBBY && !player.playing) place(player);
        connection.send(Json.of("welcome").put("id", player.id).put("room", id));
        connection.send(terrainMessage());
        broadcastRoom();
    }

    void leave(WebServer.Connection connection) {
        Player player = connection.player;
        if (player == null || player.connection != connection) return;
        player.connection = null;
        player.moving = 0;
        player.lostAt = System.currentTimeMillis();
        log("warn", player.name + " 연결 끊김");
        broadcastRoom();
    }

    private void dropLostPlayers(long now) {
        for (Player p : new ArrayList<>(players)) {
            if (p.bot || p.connection != null || phase == Phase.RESOLVING) continue;
            if (now - p.lostAt < RETURN_MILLIS) continue;
            players.remove(p);
            broadcast(Json.of("left").put("id", p.id).put("name", p.name));
            log("warn", p.name + " 나감");
            boolean wasActive = p == active;
            p.alive = false;
            if (phase == Phase.AIMING && (wasActive || survivors().size() <= 1)) nextTurn(now);
            else broadcastRoom();
        }
        if (players.stream().allMatch(p -> p.bot) && !players.isEmpty()) {
            players.clear();
            active = null;
            phase = Phase.LOBBY;
        }
    }

    // ---------------------------------------------------------------- 명령

    void command(Player player, String verb, String rest) {
        switch (verb) {
            case "move":   player.moving = Integer.signum(number(rest, 0)); break;
            case "aim":    aim(player, rest); break;
            case "weapon": choose(player, number(rest, 0)); break;
            case "fire":   fire(player, rest); break;
            case "item":   useItem(player, number(rest, -1)); break;
            case "loadout": equip(player, rest, true); break;
            case "draft":  equip(player, rest, false); break;
            case "start":  askStart(player); break;
            case "bot":    addBot(); break;
            case "chat":   chat(player, rest); break;
            default:       break;
        }
    }

    private boolean canDrive(Player player) {
        return player.playing && player.alive && (phase == Phase.LOBBY || phase == Phase.AIMING && player == active);
    }

    private void aim(Player player, String rest) {
        if (!canDrive(player)) return;
        String[] part = rest.split(" ");
        player.angle = clamp(number(part[0], player.angle), 5, 89);
        player.power = clamp(number(part[part.length - 1], player.power), 0, 100);
        broadcast(player.position());
    }

    private void choose(Player player, int index) {
        Weapon weapon = Weapon.values()[clamp(index, 0, Weapon.values().length - 1)];
        if (!canDrive(player) || player.ammo.get(weapon) == 0) return;
        player.weapon = weapon;
        broadcastRoom();
    }

    private void chat(Player player, String text) {
        String line = text.trim();
        if (line.isEmpty()) return;
        line = line.substring(0, Math.min(line.length(), 120));
        broadcast(Json.of("chat").put("id", player.id).put("name", player.name).put("text", line));
    }

    private void addBot() {
        if (phase != Phase.LOBBY || players.size() >= MAX_TANKS) return;
        Player worker = new Player(nextId++, "");
        worker.bot = true;
        worker.name = unique("worker-1");
        worker.chassis = Chassis.values()[random.nextInt(Chassis.values().length)];
        worker.items.clear();
        while (worker.items.size() < Item.SLOTS) {
            Item item = Item.values()[random.nextInt(Item.values().length)];
            if (item != Item.PROFILER && !worker.items.contains(item)) worker.items.add(item);
        }
        players.add(worker);
        place(worker);
        log("info", worker.name + " 시작 (연습 상대)");
        broadcastRoom();
    }

    // ---------------------------------------------------------------- 고르기와 아이템

    /** "탱크 아이템 아이템". 고르는 중에도 받아 두고, 정하면 준비 상태가 된다. */
    private void equip(Player player, String rest, boolean done) {
        if (phase != Phase.LOBBY) return;
        String[] part = rest.trim().split(" ");
        player.chassis = Chassis.values()[clamp(number(part[0], 0), 0, Chassis.values().length - 1)];
        player.items.clear();
        for (int i = 1; i < part.length && player.items.size() < Item.SLOTS; i++) {
            Item item = Item.values()[clamp(number(part[i], 0), 0, Item.values().length - 1)];
            if (!player.items.contains(item)) player.items.add(item);
        }
        player.ready = done;
        if (player.playing && player.alive) {
            player.hp = player.chassis.hp;
            player.fuel = player.chassis.fuel;
        }
        broadcastRoom();
    }

    private void useItem(Player player, int slot) {
        if (phase != Phase.AIMING || player != active || slot < 0 || slot >= player.items.size()) return;
        Item item = player.items.get(slot);
        boolean useless = item == Item.HOTSWAP && player.hp >= player.chassis.hp;
        if (useless || player.spent.contains(item)) return;
        apply(player, item);
        broadcastRoom();
    }

    private void apply(Player player, Item item) {
        player.spent.add(item);
        switch (item) {
            case RERUN:    player.rerun = true; break;
            case HOTSWAP:  player.hp = Math.min(player.chassis.hp, player.hp + Item.REPAIR); break;
            case OVERRIDE: player.calm = true; break;
            case FIREWALL: player.shield = true; break;
            case PROFILER: player.profiling = true; break;
            case MOVE:     relocate(player); break;
            default:       break;
        }
        log("info", player.name + " ▸ " + item.title);
        broadcast(Json.of("item").put("id", player.id).put("item", item.ordinal())
                .put("x", player.x).put("y", player.y));
    }

    /** 발 디딜 땅이 있고 남과 겹치지 않는 자리로 옮긴다. 못 찾으면 그대로 둔다. */
    private void relocate(Player player) {
        for (int attempt = 0; attempt < 60; attempt++) {
            int x = 40 + random.nextInt(Terrain.W - 80);
            boolean open = terrain.footing(x, 0) < Terrain.H - 6 && Math.abs(x - player.x) > 120;
            for (Player p : players) open &= p == player || !p.playing || !p.alive || Math.abs(p.x - x) > 50;
            if (!open) continue;
            stand(player, x);
            return;
        }
    }

    // ---------------------------------------------------------------- 한 판

    /** 아직 고르는 사람이 있으면 한 번 알려 주고, 10초 안에 다시 누르면 그대로 시작한다. */
    private void askStart(Player asker) {
        if (phase != Phase.LOBBY) return;
        asker.ready = true;
        List<String> busy = new ArrayList<>();
        for (Player p : players) {
            if (!p.bot && p.connection != null && !p.ready) busy.add(p.name);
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
        List<Player> ready = new ArrayList<>();
        for (Player p : players) {
            p.playing = false;
            if ((p.bot || p.connection != null) && ready.size() < MAX_TANKS) ready.add(p);
        }
        if (ready.size() < 2) {
            for (Player p : ready) p.playing = true;
            log("error", "두 명부터 시작할 수 있음. 벌레 아이콘으로 연습 상대를 부를 수 있음");
            return;
        }
        terrain = new Terrain(++round % Terrain.BRANCHES.length, random.nextInt(1 << 20));
        Collections.shuffle(ready, random);
        double gap = (Terrain.W - 80.0) / ready.size();
        for (int i = 0; i < ready.size(); i++) {
            Player p = ready.get(i);
            p.reset();
            p.playing = true;
            stand(p, 40 + gap * (i + .5) + (random.nextDouble() - .5) * gap * .4);
            p.facing = p.x < Terrain.W / 2.0 ? 1 : -1;
        }
        Collections.shuffle(players, random);
        active = null;
        weather.reset();
        phase = Phase.AIMING;
        broadcast(terrainMessage());
        broadcast(Json.of("start").put("branch", terrain.branch));
        log("info", "Checked out " + terrain.branch + ", " + ready.size() + "명 시작");
        nextTurn(System.currentTimeMillis());
    }

    private void nextTurn(long now) {
        List<Player> alive = survivors();
        if (active != null) active.endTurn();
        if (alive.size() <= 1) {
            finish(alive.isEmpty() ? null : alive.get(0));
            return;
        }
        int from = players.indexOf(active);
        do {
            from = (from + 1) % players.size();
        } while (!players.get(from).playing || !players.get(from).alive);
        active = players.get(from);
        active.fuel = active.chassis.fuel;
        active.moving = 0;
        if (active.ammo.get(active.weapon) == 0) active.weapon = Weapon.MAIN;
        boolean changed = weather.nextTurn();
        if (changed) broadcast(Json.of("weather").put("kind", weather.kind.name()));
        beginAim(now);
    }

    /** 같은 사람이 한 번 더 쏠 때도 여기부터 다시 한다. */
    private void beginAim(long now) {
        phase = Phase.AIMING;
        deadline = now + TURN_MILLIS;
        if (active.bot) {
            Item item = bot.pickItem(active);
            if (item != null) apply(active, item);
            bot.think(active, players, terrain, weather, now);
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

    private void fire(Player player, String rest) {
        if (phase != Phase.AIMING || player != active) return;
        aim(player, rest);
        if (player.power < 3) return;
        Weapon weapon = player.weapon;
        if (weapon.ammo > 0) player.ammo.merge(weapon, -1, Integer::sum);
        player.shots++;
        player.moving = 0;
        Json message = Json.of("shot").put("id", player.id).put("weapon", weapon.ordinal())
                .put("x", player.pivotX()).put("y", player.pivotY());
        Ballistics.Shot shot = new Ballistics(terrain, players, weather).fire(player);
        List<Json> shells = new ArrayList<>();
        for (Ballistics.Shell shell : shot.shells) {
            shells.add(new Json().put("born", shell.born).put("path", shell.path));
        }
        broadcast(message.put("shells", shells).put("events", shot.events).put("last", shot.lastTick));
        phase = Phase.RESOLVING;
        deadline = System.currentTimeMillis() + shot.lastTick * 1000L / 60 + 2300;
    }

    private void finish(Player winner) {
        phase = Phase.LOBBY;
        active = null;
        List<Json> rows = new ArrayList<>();
        for (Player p : players) {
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
        for (Player p : players) {
            if (canDrive(p)) drive(p);
        }
        if (phase == Phase.AIMING && active.bot) {
            int angle = active.angle, power = active.power;
            boolean ready = bot.aim(active, now);
            if (angle != active.angle || power != active.power) broadcast(active.position());
            if (ready) fire(active, active.angle + " " + active.power);
        }
        if (phase == Phase.AIMING && now > deadline) {
            log("warn", active.name + " 시간 초과");
            nextTurn(now);
        } else if (phase == Phase.RESOLVING && now > deadline) {
            afterShot(now);
        }
    }

    private void drive(Player p) {
        double x = p.x, y = p.y, tilt = p.tilt;
        int facing = p.facing;
        if (p.moving != 0 && p.fallSpeed == 0 && p.fuel > 0) {
            p.facing = p.moving;
            int next = clamp((int) p.x + p.moving, 9, Terrain.W - 10);
            boolean wall = terrain.solid(next, (int) p.y - 4) || terrain.solid(next + p.moving * 6, (int) p.y - 11);
            if (!wall && next != (int) p.x) {
                p.x = next;
                if (phase == Phase.AIMING) p.fuel = Math.max(0, p.fuel - weather.fuelCost());
            }
        }
        int floor = terrain.footing((int) p.x, (int) p.y - 4);
        if (floor > p.y + 3) {
            p.fallSpeed = Math.min(7, p.fallSpeed + .5);
            p.y = Math.min(floor, p.y + p.fallSpeed);
        } else {
            p.y = floor;
            p.fallSpeed = 0;
            p.tilt += (terrain.tilt((int) p.x, floor) - p.tilt) * .35;
        }
        if (x != p.x || y != p.y || facing != p.facing || Math.abs(tilt - p.tilt) > .004) broadcast(p.position());
        if (p.y > Terrain.H + 40) {
            if (phase == Phase.LOBBY) {
                place(p);
                broadcast(p.position());
            } else {
                p.hp = 0;
                p.alive = false;
                log("error", p.name + " 화면 밖으로 떨어짐");
                nextTurn(System.currentTimeMillis());
            }
        }
    }

    // ---------------------------------------------------------------- 도우미

    /** 대기 중에 들어온 사람을 가장 넓은 빈자리에 세운다. */
    private void place(Player player) {
        long standing = players.stream().filter(p -> p.playing && p != player).count();
        if (standing >= MAX_TANKS) return;
        double bestX = Terrain.W / 2.0, bestGap = -1;
        for (int x = 60; x < Terrain.W - 60; x += 20) {
            double gap = 230;
            for (Player p : players) {
                if (p != player && p.playing) gap = Math.min(gap, Math.abs(p.x - x));
            }
            gap -= Math.abs(x - Terrain.W / 2.0) * .1;
            if (gap > bestGap) {
                bestGap = gap;
                bestX = x;
            }
        }
        player.reset();
        player.playing = true;
        stand(player, bestX);
    }

    private void stand(Player p, double x) {
        p.x = clamp((int) x, 12, Terrain.W - 13);
        p.y = terrain.footing((int) p.x, 0);
        p.tilt = terrain.tilt((int) p.x, (int) p.y);
        p.fallSpeed = 0;
    }

    private List<Player> survivors() {
        List<Player> alive = new ArrayList<>();
        for (Player p : players) {
            if (p.playing && p.alive) alive.add(p);
        }
        return alive;
    }

    private Player find(String token) {
        for (Player p : players) {
            if (!p.bot && p.token.equals(token)) return p;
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
        return players.stream().anyMatch(p -> name.equals(p.name));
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
        return Json.of("terrain").put("w", Terrain.W).put("h", Terrain.H).put("seed", terrain.seed)
                .put("branch", terrain.branch).put("bits", terrain.encode());
    }

    private void broadcastRoom() {
        List<Json> list = new ArrayList<>();
        for (Player p : players) list.add(p.describe());
        broadcast(Json.of("room").put("phase", phase.name()).put("active", active == null ? 0 : active.id)
                .put("wind", phase == Phase.LOBBY ? 0 : weather.wind)
                .put("weather", phase == Phase.LOBBY ? "CLEAR" : weather.kind.name())
                .put("eyeX", weather.eyeX).put("eyeY", weather.eyeY).put("left", Math.max(0, deadline - System.currentTimeMillis()))
                .put("players", list));
    }

    private void log(String level, String text) {
        broadcast(Json.of("log").put("level", level).put("text", text));
    }

    private void broadcast(Json message) {
        String text = message.toString();
        for (Player p : players) {
            if (p.connection != null) p.connection.send(text);
        }
    }
}
