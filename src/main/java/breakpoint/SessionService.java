package breakpoint;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

/**
 * 방 하나. 라운드가 이어지고, 들어온 사람은 언제든 바로 참여한다. 이 방의 상태는 여기서만 바뀐다.
 * 모든 방의 일은 스레드 하나에서 차례로 처리하므로 잠금이 필요 없다.
 */
final class SessionService {

    static final int TICK_MILLIS = 33;
    static final int MAX_ACTIVE = 16;
    static final int RESTART_MILLIS = 3_000;
    static final int GUARD_MILLIS = 3_000;
    static final int DETACH_MILLIS = 1_000;
    static final int KEEP_MILLIS = 600_000;
    static final int CREDIT_MILLIS = 8_000;
    /** 개인전에서 금을 이만큼 들거나, 이만큼 쓰러뜨리면 라운드가 끝난다. */
    static final int GOLD = Integer.getInteger("gold", 30), KILLS = Integer.getInteger("kills", 20);
    static final int REST_MILLIS = 10_000;
    /** 라운드를 이만큼 먼저 이기면 최종 승리다. 그다음에는 승수를 비우고 새 판을 연다. */
    static final int WINS = Integer.getInteger("wins", 3);
    static final int FINAL_MILLIS = Integer.getInteger("finalSeconds", 15) * 1000;
    /** 최종 승리 뒤 방에 다시 모일 때, 첫 사람이 고르고 나서 나머지를 기다리는 시간. */
    static final int GATHER_MILLIS = Integer.getInteger("gatherSeconds", 20) * 1000;
    /** 방장이 끊기고 이만큼 돌아오지 않으면 다음 사람이 방장이 된다. */
    static final int HAND_OVER_MILLIS = 10_000;
    /** 아무도 없는 방을 없애기까지. 새로 고치는 사이에 사라지지 않게 조금 기다린다. */
    static final int LINGER_MILLIS = 20_000;
    static final int COIN_MILLIS = 2_200;
    /** 워커 수. 처음에는 없고, 부를 때마다 다음 값으로 넘어간다. */
    static final int[] POOL = {0, 1, 3, 7};
    /** 워커의 이름. 이름난 개발자들에게서 땄다. */
    private static final String[] CREW = {"Ada", "Turing", "Dijkstra", "Knuth", "Ritchie", "Thompson", "Kernighan", "Gosling", "Liskov", "Lamport", "Guido", "Matz"};

    final String id;
    final String title;
    final Template template;
    private final Random random = new Random();
    private final List<Member> members = new ArrayList<>();
    private final List<Coin> coins = new ArrayList<>();
    /** 팀전이 아니면 null. */
    private final Rollout rollout;
    private Document document;
    private PathResolver resolver;
    /** 팀마다 이번 라운드와 이번 판에 쓰러뜨린 수, 이번 판에서 이긴 라운드. 0번은 쓰지 않는다. */
    private final int[] teamKills = new int[3], teamAll = new int[3], teamWins = new int[3];

    private int pool;
    private int nextId = 1;
    private int nextCoin = 1;
    private int supply;
    private int round = 1;
    private long coinAt, startedAt, emptyAt;
    /** 라운드가 끝나 쉬는 동안이면 다음 라운드를 여는 때. 아니면 0. */
    private long nextRoundAt;
    /** 방금 끝난 라운드로 최종 승리가 났는가. */
    private boolean decided;
    /** 한 게임이 끝나 방에 다시 모이는 중인가. 모두 고르면 새 게임을 연다. */
    private boolean gathering;
    /** 다 고르지 않았어도 시작하는 때. 아직 아무도 고르지 않았으면 0. */
    private long gatherUntil;
    /** 방장. 방을 만든 사람이고, 나가면 가장 먼저 들어온 사람이 이어받는다. */
    private Member host;
    private boolean dirty;

    SessionService(String id, String title, Template template) {
        this.id = id;
        this.title = title;
        this.template = template;
        rollout = template.teams ? new Rollout(random) : null;
        document = draw();
        resolver = new PathResolver(document, members);
    }

    private Document draw() {
        return new Document(template, random.nextInt(1 << 20));
    }

    /** 이 방에 이어져 있는 사람 수. */
    int people() {
        return (int) members.stream().filter(p -> p.connection != null).count();
    }

    boolean expired(long now) {
        return emptyAt != 0 && now - emptyAt > LINGER_MILLIS;
    }

    /** 목록에 보일 한 줄. */
    Json summary() {
        return new Json().put("id", id).put("title", title).put("template", template.ordinal()).put("people", people()).put("round", round);
    }

    // ---------------------------------------------------------------- 접속

    /** 같은 토큰으로 돌아오면 이름과 점수를 이어 간다. */
    void join(WebServer.Connection connection, String token, String setup, String name) {
        long now = System.currentTimeMillis();
        Member known = find(token), member = known == null ? new Member(nextId++, token) : known;
        if (known == null) {
            members.add(member);
            member.name = unique(name, member);
            equip(member, setup);
        } else {
            // 탭을 복제하면 같은 토큰이 둘이 된다. 먼저 있던 쪽을 목록으로 돌려보낸다.
            if (member.connection != null) member.connection.member = null;
            if (member.connection != null) member.connection.send(Json.of("moved"));
            equip(member, setup);
            if (!name.trim().isEmpty()) member.name = unique(name, member);
        }
        if (members.stream().anyMatch(p -> p != member && p.connection != null)) dismiss(now);
        else if (host != member) appoint(member);
        member.connection = connection;
        // 처음 들어왔으면 직업을 고를 때까지 기다린다. 새로 고친 것이면 바로 이어 간다.
        member.away = member.fresh;
        member.returned = member.fresh && decided && nextRoundAt != 0;
        if (member.fresh) member.team = template.teams ? smaller(member) : 0;
        connection.member = member;
        connection.send(Json.of("welcome").put("id", member.id).put("room", id).put("title", title).put("template", template.ordinal()).put("teams", template.teams).put("fresh", member.fresh));
        connection.send(document.describe());
        connection.send(coinList());
        connection.send(roundNews(now));
        if (rollout != null) connection.send(rollout.describe(now));
        if (gathering) connection.send(lobby(false, now));
        log("info", member.name + " connected");
        if (!member.playing && !member.isAbsent() && now >= member.restartAt && !barred(member, now)) attach(member, now);
        dirty = true;
    }

    /** gone이면 스스로 나간 것이라 바로 빠지고 들고 있던 금도 두고 간다. 아니면 끊긴 것이라 잠깐 기다린다. */
    void leave(WebServer.Connection connection, boolean gone) {
        Member member = connection.member;
        connection.member = null;
        if (member == null || member.connection != connection) return;
        member.connection = null;
        idle(member);
        member.absentAt = System.currentTimeMillis();
        if (gone) {
            withdraw(member, member.absentAt);
            member.fresh = true;
            if (host == member) succeed();
        }
        log("info", member.name + " disconnected");
        dirty = true;
    }

    private void appoint(Member member) {
        host = member;
        dirty = true;
    }

    boolean isHost(Member member) {
        return member == host;
    }

    /** 남은 사람 가운데 가장 먼저 들어온 사람이 방장이 된다. 아무도 없으면 다음에 들어오는 사람이다. */
    private void succeed() {
        Member next = members.stream().filter(p -> p != host && p.connection != null).findFirst().orElse(null);
        appoint(next);
        if (next != null) log("info", next.name + " is now the project owner");
    }

    /** 방장이 게임을 끝냈다. 모두를 내보내고 그 접속들을 돌려준다. */
    List<WebServer.Connection> shut() {
        List<WebServer.Connection> all = new ArrayList<>();
        for (Member p : members) if (p.connection != null) all.add(p.connection);
        Json news = Json.of("closed").put("by", host == null ? "" : host.name).put("id", host == null ? 0 : host.id);
        broadcast(news);
        for (WebServer.Connection each : all) each.member = null;
        members.clear();
        return all;
    }

    /** 들고 있던 금을 두고 바로 빠진다. 다시 서면 처음부터다. */
    private void withdraw(Member member, long now) {
        if (member.playing) spill(member, now);
        if (rollout != null) rollout.drop(member, document);
        // 라운드 도중에 나가거나 팀을 바꾸면 그 라운드에는 다시 서지 못한다.
        member.out |= late(now);
        member.playing = member.alive = member.resume = false;
        member.restartAt = now;
        dirty = true;
    }

    /** 팀전 라운드가 시작되고 한참 지나 도중에 설 수 없는 때인가. */
    private boolean late(long now) {
        return rollout != null && rollout.running && now - startedAt > Rollout.LATE_MILLIS;
    }

    /** 이번 라운드에 더 설 수 없는가. 쓰러졌거나 너무 늦게 왔으면 그렇고, 잠깐 숨겼던 것은 괜찮다. */
    private boolean barred(Member p, long now) {
        if (late(now) && !p.resume && !p.out) {
            p.out = true;
            dirty = true;
        }
        return p.out && rollout != null && rollout.running;
    }

    /** 사람이 적은 팀. 같으면 첫째 팀이다. */
    private int smaller(Member except) {
        return crew(1, except) <= crew(2, except) ? 1 : 2;
    }

    private int crew(int team, Member except) {
        return (int) members.stream().filter(p -> p != except && p.team == team && (p.worker != null || p.connection != null)).count();
    }

    /** 0이면 알아서 고른다. 한쪽이 둘 넘게 많아지는 쪽으로는 옮기지 않는다. */
    private void side(Member member, int wanted, long now) {
        if (!template.teams) return;
        int team = wanted < 1 || wanted > 2 || crew(wanted, member) > crew(3 - wanted, member) + 1 ? smaller(member) : wanted;
        if (wanted == 0 && !member.fresh || team == member.team) return;
        withdraw(member, now);
        member.team = team;
    }

    // ---------------------------------------------------------------- 명령

    void command(Member member, String verb, String rest) {
        long now = System.currentTimeMillis();
        switch (verb) {
            case "team":   side(member, number(rest, 0), now); break;
            case "move":   steer(member, rest); break;
            case "aim":    aim(member, rest); break;
            case "weapon": choose(member, number(rest, 0)); break;
            case "fire":   press(member, number(rest, 0) == 1, now); break;
            case "use":    member.using = number(rest, 0) == 1; break;
            case "toss":   launch(member, Runner.COLLECTOR, now); break;
            case "item":   useItem(member, number(rest, -1), now); break;
            case "setup":  configure(member, rest, now); break;
            case "away":   leaveDesk(member, number(rest, 0) == 1, now); break;
            case "pool":   resize(); break;
            case "back":   comeBack(member, now); break;
            case "chat":   chat(member, rest); break;
            default:       break;
        }
    }

    private void aim(Member member, String rest) {
        if (!member.alive || now() < member.suspendedUntil) return;
        String[] part = rest.split(" ");
        member.angle = Math.floorMod(number(part[0], (int) member.angle), 360);
        member.distance = clamp(number(part[part.length - 1], member.distance), 0, 400);
        member.touched = true;
    }

    private static long now() {
        return System.currentTimeMillis();
    }

    private void steer(Member member, String rest) {
        String[] part = rest.split(" ");
        member.dx = Integer.signum(number(part[0], 0));
        member.dy = part.length > 1 ? Integer.signum(number(part[1], 0)) : 0;
    }

    private void choose(Member member, int kind) {
        member.runner = Runner.values()[clamp(kind, 0, Runner.values().length - 1)];
        member.wantedUntil = 0;
        dirty = true;
    }

    /** 덜 쉰 채로 짧게 눌러도 0.25초 안에 쉬는 것이 끝나면 나간다. */
    private void press(Member member, boolean on, long now) {
        member.trigger = on;
        if (!on) return;
        member.wantedUntil = now + 250;
        launch(member, member.runner, now);
    }

    private static void idle(Member member) {
        member.dx = member.dy = 0;
        member.trigger = member.using = false;
        member.wantedUntil = 0;
    }

    private void launch(Member member, Runner runner, long now) {
        int kind = runner.ordinal();
        if (!member.alive || nextRoundAt != 0 || now < member.suspendedUntil || now < member.readyAt[kind] || member.rounds[kind] <= 0) return;
        if (!resolver.launch(member, runner, now)) return;
        int rest = member.profile.gear(runner).rest;
        for (int i = 0; i < member.readyAt.length; i++) member.readyAt[i] = Math.max(member.readyAt[i], now + Math.min(Runner.GAP, rest));
        // 틱 사이에 낀 시간만큼 늦어지지 않게 반 틱은 봐준다.
        member.readyAt[kind] = now + (member.rerunUntil > now ? rest / 2 : rest) - TICK_MILLIS / 2;
        member.wantedUntil = 0;
        if (runner != Runner.REBASE) member.rounds[kind]--;
        if (!member.firm && member.guardUntil > now) {
            member.guardUntil = 0;
            dirty = true;
        }
        // 자주 있는 일이라 명단 전체 대신 낸 사람에게만 알린다.
        tell(member, now);
    }

    private static void tell(Member member, long now) {
        if (member.connection != null) member.connection.send(Json.of("rest").put("wait", member.rests(now)).put("rounds", member.loads()));
    }

    private void useItem(Member member, int slot, long now) {
        if (!member.alive || now < member.suspendedUntil || slot < 0 || slot >= member.items.size()) return;
        Task item = member.items.get(slot);
        if (member.spent.contains(item) || item == Task.HOTSWAP && member.hp >= member.profile.hp) return;
        member.spent.add(item);
        switch (item) {
            case RERUN:    member.rerunUntil = now + Task.LASTS_MILLIS; break;
            case HOTSWAP:  member.hp = Math.min(member.profile.hp, member.hp + Task.REPAIR); break;
            case ASYNC:    member.hasteUntil = now + Task.LASTS_MILLIS; break;
            case FIREWALL: member.shield = Task.WALL; break;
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

    /** "구성,작업,작업". 모르는 값은 가까운 값으로 고친다. 팀전에서는 아이템을 들지 않는다. */
    private void equip(Member member, String setup) {
        String[] part = setup.split(",");
        member.nextProfile = Profile.values()[clamp(number(part[0], 0), 0, Profile.values().length - 1)];
        List<Task> items = new ArrayList<>();
        for (int i = 1; i < part.length && items.size() < Task.SLOTS && !template.teams; i++) {
            Task item = Task.values()[clamp(number(part[i], 0), 0, Task.values().length - 1)];
            if (!items.contains(item)) items.add(item);
        }
        member.nextItems = items;
    }

    private void leaveDesk(Member member, boolean away, long now) {
        if (away == member.away) return;
        member.away = away;
        idle(member);
        member.absentAt = now;
        dirty = true;
    }

    /** 연습 상대는 혼자일 때만 부를 수 있다. */
    private void resize() {
        if (people() > 1) return;
        pool = (pool + 1) % POOL.length;
        log("info", "worker pool size = " + POOL[pool]);
    }

    /** 다른 사람이 들어오면 연습 상대를 모두 돌려보내고, 연습하며 쌓은 기록도 비워 새 판을 연다. */
    private void dismiss(long now) {
        if (pool == 0 && members.stream().noneMatch(p -> p.worker != null)) return;
        pool = 0;
        members.removeIf(p -> p.worker != null);
        log("info", "worker pool closed, new build started");
        decided = true;
        begin(now);
    }

    private void chat(Member member, String text) {
        String line = text.trim();
        if (line.isEmpty()) return;
        line = line.substring(0, Math.min(line.length(), 120));
        broadcast(Json.of("chat").put("id", member.id).put("name", member.name).put("text", line));
    }

    // ---------------------------------------------------------------- 시계

    void tick(long now) {
        members.removeIf(p -> p.worker == null && p.connection == null && !p.playing && now - p.absentAt > KEEP_MILLIS);
        if (members.stream().noneMatch(p -> p.connection != null)) {
            rest(now);
            return;
        }
        emptyAt = 0;
        if (startedAt == 0) open(now);
        fillPool();
        if (host != null && host.connection == null && now - host.absentAt > HAND_OVER_MILLIS && people() > 0) succeed();
        // 최종 결과를 모두 닫고 돌아왔으면 남은 시간을 기다리지 않는다.
        if (decided && nextRoundAt != 0 && members.stream().allMatch(p -> p.worker != null || p.connection == null || p.returned)) nextRoundAt = now;
        if (nextRoundAt != 0 && now >= nextRoundAt) {
            gathering = decided;
            begin(now);
            if (gathering) regroup(now);
        }
        if (nextRoundAt == 0) sprinkle(now);
        for (Member p : new ArrayList<>(members)) {
            if (p.alive) act(p, now);
            else if (now >= p.restartAt) restart(p, now);
        }
        for (int i = 0; i < 2; i++) resolver.step(now);
        for (Member p : members) {
            if (p.alive && p.hp <= 0) terminate(p, now);
        }
        if (gathering && gathered(now)) {
            gathering = false;
            broadcast(Json.of("lobby").put("open", false));
            log("info", "all configurations ready");
            open(now);
        }
        judge(now);
        flush(now);
    }

    // ---------------------------------------------------------------- 한 게임이 끝난 뒤

    /** 결과를 다 본 사람은 먼저 방으로 돌아와 직업과 팀을 고른다. */
    private void comeBack(Member member, long now) {
        if (!decided || nextRoundAt == 0 || member.returned) return;
        member.returned = true;
        reseat(member, now);
    }

    /** 처음 들어왔을 때처럼 고르고 나야 자리에 선다. */
    private void reseat(Member member, long now) {
        member.fresh = member.away = true;
        idle(member);
        member.absentAt = now;
        member.playing = member.alive = member.resume = false;
        member.restartAt = now;
        dirty = true;
    }

    /** 새 게임을 열기 전에 모두 방으로 모은다. 먼저 고른 사람은 기다리는 동안 자유롭게 다닌다. */
    private void regroup(long now) {
        gatherUntil = 0;
        for (Member p : members) {
            if (p.worker != null) continue;
            boolean seated = p.returned;
            p.returned = false;
            if (!seated) reseat(p, now);
            if (p.connection != null) p.connection.send(lobby(!seated, now));
        }
    }

    /** pick이면 그 사람에게 고르는 창을 띄운다. */
    private Json lobby(boolean pick, long now) {
        return Json.of("lobby").put("open", true).put("pick", pick).put("left", gatherUntil == 0 ? 0 : (int) Math.max(1, gatherUntil - now));
    }

    /** 모두 골랐거나, 누군가 고르고 나서 충분히 기다렸는가. */
    private boolean gathered(long now) {
        long here = 0, ready = 0;
        for (Member p : members) {
            if (p.worker != null || p.connection == null) continue;
            here++;
            if (p.isReady()) ready++;
        }
        if (ready == 0) return false;
        if (gatherUntil == 0 && ready < here) {
            gatherUntil = now + GATHER_MILLIS;
            broadcast(lobby(false, now));
        }
        return ready == here || now >= gatherUntil;
    }

    // ---------------------------------------------------------------- 라운드와 금

    /** 새 미로에서 기록을 비우고 모두 다시 시작한다. */
    private void begin(long now) {
        round = decided ? 1 : round + 1;
        if (rollout != null) rollout.attackers = 3 - rollout.attackers;
        if (decided) {
            Arrays.fill(teamAll, 0);
            Arrays.fill(teamWins, 0);
            for (Member p : members) p.wins = p.allKills = p.allDeaths = 0;
        }
        decided = false;
        open(now);
    }

    private void open(long now) {
        nextRoundAt = 0;
        startedAt = now;
        document = draw();
        resolver = new PathResolver(document, members);
        coins.clear();
        teamKills[1] = teamKills[2] = 0;
        broadcast(document.describe());
        for (Member p : members) {
            p.kills = p.deaths = p.gold = 0;
            p.resume = p.out = false;
            p.alive = p.playing = false;
            p.restartAt = now;
        }
        if (rollout != null) rollout.begin(ready(), now);
        // 팀전에는 줍는 것이 없다.
        for (int i = 0; i < 8 && !template.teams; i++) drop(Coin.Kind.GOLD, document.deposit(), 0);
        for (int i = 0; i < 9 && !template.teams; i++) drop(Coin.Kind.values()[1 + i % 3], document.deposit(), 0);
        for (int i = 0; i < 2 && !template.teams; i++) drop(Coin.Kind.RADAR, document.deposit(), 0);
        broadcast(roundNews(now));
        broadcast(coinList());
        dirty = true;
    }

    private void judge(long now) {
        if (nextRoundAt != 0 || gathering) return;
        if (rollout != null) {
            advance(now);
            return;
        }
        Member winner = null;
        for (Member p : members) {
            if (p.gold < GOLD && p.kills < KILLS) continue;
            if (winner == null || p.gold + p.kills > winner.gold + winner.kills) winner = p;
        }
        if (winner != null) conclude(0, winner, now);
    }

    /** 두 팀에 모두 사람이 있는가. */
    private boolean ready() {
        return !gathering && present(1) && present(2);
    }

    private boolean present(int team) {
        return members.stream().anyMatch(p -> p.team == team && !p.fresh && (!p.isAbsent() || p.playing || p.resume));
    }

    /** 상대가 없으면 자유롭게 다니며 기다리고, 두 팀이 모이면 새로 시작한다. */
    private void advance(long now) {
        if (rollout.running != ready()) {
            // 막 들어온 사람까지 함께 시작하도록 기록만 비우고 다시 연다. 이긴 횟수와 라운드는 그대로다.
            open(now);
            return;
        }
        if (!rollout.running) return;
        for (Member p : members) {
            if (p.resume && p.isAbsent() && now - p.absentAt > Rollout.AWAY_MILLIS) {
                p.resume = false;
                p.out = true;
                dirty = true;
            }
        }
        int team = rollout.step(members, document, now);
        if (team == 0) return;
        if (rollout.reason.equals("shipped")) {
            document.carve((int) rollout.x, (int) rollout.y, 48, now);
            resolver.events.add(Json.of("boom").put("id", 0).put("by", 0).put("gold", 20).put("x", (int) rollout.x).put("y", (int) rollout.y).put("r", 48)
                    .put("hits", new ArrayList<Json>()).put("held", new ArrayList<Integer>()));
        }
        conclude(team, null, now);
    }

    private int teamGold(int team) {
        return members.stream().filter(p -> p.team == team).mapToInt(p -> p.gold).sum();
    }

    /** 이긴 횟수를 더하고, 모두의 마지막 기록을 보낸다. 나중에 누가 나가도 결과 창은 그대로다. */
    private void conclude(int team, Member winner, long now) {
        teamWins[team]++;
        for (int i = 1; i <= 2; i++) teamAll[i] += teamKills[i];
        List<Json> board = new ArrayList<>();
        for (Member p : members) {
            p.trigger = false;
            boolean took = p.playing || p.kills + p.deaths + p.gold > 0;
            if (p == winner || team != 0 && p.team == team && took) p.wins++;
            p.allKills += p.kills;
            p.allDeaths += p.deaths;
            if (took || p.wins + p.allKills + p.allDeaths > 0) board.add(new Json().put("id", p.id).put("name", p.name).put("team", p.team).put("gold", p.gold).put("kills", p.kills).put("deaths", p.deaths).put("wins", p.wins)
                    .put("allKills", p.allKills).put("allDeaths", p.allDeaths));
        }
        decided = (winner == null ? teamWins[team] : winner.wins) >= WINS;
        int next = decided ? FINAL_MILLIS : REST_MILLIS;
        nextRoundAt = now + next;
        resolver.events.add(Json.of("finish").put("id", winner == null ? 0 : winner.id).put("name", winner == null ? "" : winner.name).put("team", team)
                .put("reason", rollout == null ? "" : rollout.reason).put("attackers", rollout == null ? 0 : rollout.attackers)
                .put("round", round).put("seconds", (int) ((now - startedAt) / 1000)).put("next", next).put("decided", decided).put("sides", sides()).put("board", board));
        dirty = true;
    }

    /** 두 팀의 합계. 개인전이면 비어 있다. */
    private List<Json> sides() {
        List<Json> list = new ArrayList<>();
        for (int team = 1; template.teams && team <= 2; team++) {
            list.add(new Json().put("team", team).put("kills", teamKills[team]).put("gold", teamGold(team)).put("allKills", teamAll[team]).put("wins", teamWins[team]));
        }
        return list;
    }

    private Json roundNews(long now) {
        return Json.of("round").put("round", round).put("gold", GOLD).put("kills", KILLS).put("wins", WINS).put("age", (int) (now - startedAt)).put("next", (int) Math.max(0, nextRoundAt - now));
    }

    /** 사람이 많을수록 더 많이 놓인다. */
    private int wantedCoins() {
        return 10 + 2 * (int) members.stream().filter(p -> p.playing).count();
    }

    private void sprinkle(long now) {
        if (template.teams || now < coinAt) return;
        coinAt = now + COIN_MILLIS;
        List<Json> fresh = new ArrayList<>();
        long gold = coins.stream().filter(coin -> coin.kind == Coin.Kind.GOLD).count();
        if (gold < wantedCoins()) fresh.add(place(Coin.Kind.GOLD, now));
        // 총알, 총, 수류탄은 금보다 드물게 놓인다.
        if (++supply % 2 == 0 && coins.size() - gold < wantedCoins() * 3 / 4) fresh.add(place(extra(), now));
        if (!fresh.isEmpty()) resolver.events.add(Json.of("coin").put("coins", fresh));
    }

    /** 레이더는 드물게, 한 번에 세 개까지만 놓인다. */
    private Coin.Kind extra() {
        boolean many = coins.stream().filter(coin -> coin.kind == Coin.Kind.RADAR).count() >= 3;
        return !many && random.nextInt(4) == 0 ? Coin.Kind.RADAR : Coin.Kind.values()[1 + random.nextInt(3)];
    }

    private Json place(Coin.Kind kind, long now) {
        double[] spot = document.deposit();
        for (int i = 0; i < 6 && crowded(spot); i++) spot = document.deposit();
        return drop(kind, spot, now).describe();
    }

    private boolean crowded(double[] spot) {
        return coins.stream().anyMatch(coin -> Math.hypot(coin.x - spot[0], coin.y - spot[1]) < 60);
    }

    private Coin drop(Coin.Kind kind, double[] spot, long readyAt) {
        Coin coin = new Coin(nextCoin++, kind, spot[0], spot[1], readyAt);
        coins.add(coin);
        return coin;
    }

    /** 들고 있던 금을 쓰러진 자리 둘레의 길에 모두 떨어뜨린다. */
    private void spill(Member p, long now) {
        if (p.gold == 0) return;
        double[] center = document.fits(p.x, p.y) ? new double[] {p.x, p.y} : document.nearest(p.x, p.y);
        int[] steps = document.distances(Document.rowOf(center[1]), Document.colOf(center[0]));
        List<Integer> near = new ArrayList<>();
        for (int at = 0; at < steps.length; at++) if (steps[at] >= 0 && steps[at] % 2 == 0) near.add(at);
        near.sort((a, b) -> steps[a] - steps[b]);
        List<Json> fresh = new ArrayList<>();
        for (int i = 0; i < p.gold; i++) {
            int at = near.get(Math.min(i, near.size() - 1));
            fresh.add(drop(Coin.Kind.GOLD, new double[] {at % Document.COLS * Document.CELL_W, Document.middle(at / Document.COLS)}, now + 500).describe());
        }
        p.gold = 0;
        resolver.events.add(Json.of("coin").put("from", p.id).put("coins", fresh));
    }

    private void collect(Member p, long now) {
        if (nextRoundAt != 0) return;
        List<Integer> taken = new ArrayList<>(), kinds = new ArrayList<>();
        for (Coin coin : coins) {
            if (now < coin.readyAt || Math.hypot(coin.x - p.x, coin.y - p.y) >= Coin.REACH || !take(p, coin.kind)) continue;
            taken.add(coin.id);
            kinds.add(coin.kind.ordinal());
        }
        if (taken.isEmpty()) return;
        coins.removeIf(coin -> taken.contains(coin.id));
        resolver.events.add(Json.of("take").put("id", p.id).put("gold", p.gold).put("coins", taken).put("kinds", kinds));
        dirty = true;
    }

    /** 더 들 수 없으면 그대로 두고 false. */
    private static boolean take(Member p, Coin.Kind kind) {
        switch (kind) {
            case GOLD:
                if (p.gold >= GOLD) return false;
                p.gold++;
                return true;
            case ROUNDS:
                return p.load(Runner.STREAM, p.profile.gear(Runner.STREAM).found) | (p.owned && p.load(Runner.POINTER, p.profile.gear(Runner.POINTER).found / 2));
            case POINTER:
                p.owned = true;
                return p.load(Runner.POINTER, p.profile.gear(Runner.POINTER).found);
            case COLLECTOR:
                return p.load(Runner.COLLECTOR, p.profile.gear(Runner.COLLECTOR).found);
            default:
                return true;
        }
    }

    private Json coinList() {
        List<Json> list = new ArrayList<>();
        for (Coin coin : coins) list.add(coin.describe());
        return Json.of("coins").put("coins", list);
    }

    /** 아무도 없으면 멈춰 두고, 불러 둔 워커도 돌려보낸다. */
    private void rest(long now) {
        if (emptyAt == 0) emptyAt = now;
        gathering = false;
        pool = 0;
        members.removeIf(p -> p.worker != null);
        for (Member p : members) p.playing = p.alive = false;
        if (rollout != null && rollout.running) open(now);
        resolver.traces.clear();
        resolver.events.clear();
    }

    private void fillPool() {
        long workers = members.stream().filter(p -> p.worker != null).count();
        int wanted = POOL[pool];
        if (workers < wanted) {
            Member member = new Member(nextId++, "");
            member.worker = new Worker();
            member.name = unique(CREW[random.nextInt(CREW.length)], member);
            member.nextProfile = Profile.values()[random.nextInt(Profile.values().length)];
            member.fresh = false;
            member.team = template.teams ? smaller(member) : 0;
            member.out = late(now());
            members.add(member);
            dirty = true;
        } else if (workers > wanted) {
            Member last = members.stream().filter(p -> p.worker != null).reduce((a, b) -> b).orElse(null);
            if (rollout != null) rollout.drop(last, document);
            members.remove(last);
            dirty = true;
        }
    }

    private void act(Member p, long now) {
        if (p.isAbsent() && now - p.absentAt > DETACH_MILLIS) {
            p.alive = p.playing = false;
            p.resume = true;
            if (rollout != null) rollout.drop(p, document);
            p.restartAt = now;
            dirty = true;
            return;
        }
        if (now < p.suspendedUntil) return;
        if (p.suspendedUntil != 0) {
            p.suspendedUntil = 0;
            dirty = true;
        }
        if (p.worker != null) {
            if (p.hp < p.profile.hp * .45) useItem(p, p.items.indexOf(Task.HOTSWAP), now);
            if (p.worker.step(p, members, coins, document, now)) launch(p, Runner.COLLECTOR, now);
        }
        if (p.trigger || now < p.wantedUntil) launch(p, p.runner, now);
        if (p.rounds[0] < Runner.SPARE && now >= p.spareAt) {
            p.spareAt = now + Runner.SPARE_MILLIS;
            p.rounds[0]++;
            tell(p, now);
        }
        int own = p.profile.own.ordinal();
        if (p.rounds[own] < p.profile.spare) {
            if (p.ownAt == 0) p.ownAt = now + p.profile.spareMillis;
            else if (now >= p.ownAt) {
                p.ownAt = 0;
                p.rounds[own]++;
                tell(p, now);
            }
        } else p.ownAt = 0;
        drive(p, now);
        collect(p, now);
    }

    private void restart(Member p, long now) {
        if (p.playing) {
            p.playing = false;
            dirty = true;
        }
        if (!p.isAbsent() && !barred(p, now)) attach(p, now);
    }

    /** 자리가 꽉 찼으면 다음 틱에 다시 해 본다. */
    private void attach(Member p, long now) {
        if (members.stream().filter(each -> each.playing).count() >= MAX_ACTIVE) return;
        p.firm = !p.resume;
        if (!p.resume) p.reset();
        p.resume = p.fresh = false;
        stand(p, opening(p));
        p.playing = p.alive = true;
        p.guardUntil = now + GUARD_MILLIS;
        if (p.worker != null) p.worker.forget();
        broadcast(Json.of("place").put("id", p.id).put("x", p.x).put("y", p.y).put("why", ""));
        dirty = true;
    }

    private void terminate(Member p, long now) {
        Member by = p.foe != null && now - p.foeAt < CREDIT_MILLIS ? p.foe : null;
        p.hp = 0;
        p.alive = false;
        p.playing = true;
        idle(p);
        spill(p, now);
        if (rollout != null) {
            rollout.drop(p, document);
            p.out = rollout.running;
        }
        p.deaths++;
        p.foe = null;
        p.restartAt = now + RESTART_MILLIS;
        if (by != null && nextRoundAt == 0) {
            by.kills++;
            teamKills[by.team]++;
        }
        resolver.events.add(Json.of("kill").put("id", p.id).put("name", p.name).put("by", by == null ? 0 : by.id).put("who", by == null ? "" : by.name));
        dirty = true;
    }

    // ---------------------------------------------------------------- 이동

    private void drive(Member p, long now) {
        if (p.dx == 0 && p.dy == 0) return;
        double each = p.dx != 0 && p.dy != 0 ? Math.sqrt(.5) : 1;
        for (p.stride += p.profile.speed * (p.hasteUntil > now ? Task.HASTE : 1); p.stride >= 1; p.stride--) {
            boolean moved = walk(p, p.dx * each, 0) | walk(p, 0, p.dy * each);
            if (!moved) slip(p);
        }
        p.touched = true;
    }

    private boolean walk(Member p, double dx, double dy) {
        if (dx == 0 && dy == 0 || !document.fits(p.x + dx, p.y + dy)) return false;
        p.x += dx;
        p.y += dy;
        return true;
    }

    /** 모퉁이에 살짝 걸리면 트인 쪽으로 비켜 준다. */
    private void slip(Member p) {
        for (int off = 1; off <= 7; off++) {
            for (int side = -1; side <= 1; side += 2) {
                double x = p.x + (p.dx == 0 ? off * side : p.dx), y = p.y + (p.dy == 0 ? off * side : p.dy);
                if (document.fits(x, y) && walk(p, p.dx == 0 ? side : 0, p.dy == 0 ? side : 0)) return;
            }
        }
    }

    private void stand(Member p, double[] spot) {
        p.x = spot[0];
        p.y = spot[1];
        p.touched = true;
    }

    /** 몇 군데 골라 보고 남과 알맞게 떨어진 곳을 쓴다. 너무 멀면 서로 찾아다니기만 하게 된다. */
    private double[] opening(Member member) {
        if (member.team != 0) return document.base(member.team == rollout.attackers ? 1 : 2);
        double[] best = document.opening();
        double bestGap = -Document.W;
        for (int i = 0; i < 12; i++) {
            double[] spot = document.opening();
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
        Json progress = rollout == null ? null : rollout.news(members, now);
        if (progress != null) broadcast(progress);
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
        broadcast(Json.of("roster").put("members", list).put("sides", sides()).put("host", host == null ? 0 : host.id));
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
        if (self.worker != null) for (int i = 0; i < 40 && taken(wanted, self); i++) wanted = CREW[random.nextInt(CREW.length)];
        String base = wanted.trim().isEmpty() ? "guest" : wanted.trim();
        base = base.substring(0, Math.min(12, base.length()));
        String name = base;
        for (int n = 2; taken(name, self); n++) {
            name = base + "-" + n;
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
