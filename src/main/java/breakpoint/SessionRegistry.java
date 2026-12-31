package breakpoint;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** 열린 방들과, 아직 고르고 있는 사람들. 모든 일을 스레드 하나에서 차례로 처리한다. */
final class SessionRegistry {

    static final int MAX_ROOMS = 20;
    private static final int MAX_TITLE = 24;
    private static final int PUBLISH_TICKS = 10;

    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private final Random random = new Random();
    private final Map<String, SessionService> rooms = new LinkedHashMap<>();
    private final Set<WebServer.Connection> waiting = new LinkedHashSet<>();
    private final String catalog = Template.catalog().toString();
    private String published = "";
    private int ticks;

    void start() {
        loop.scheduleAtFixedRate(guard(this::tick), SessionService.TICK_MILLIS, SessionService.TICK_MILLIS, TimeUnit.MILLISECONDS);
    }

    void submit(Runnable work) {
        loop.execute(guard(work));
    }

    /** 한 방에서 난 오류가 다른 방을 멈추지 않게 한다. */
    private static Runnable guard(Runnable work) {
        return () -> {
            try {
                work.run();
            } catch (RuntimeException broken) {
                broken.printStackTrace();
            }
        };
    }

    private void tick() {
        long now = System.currentTimeMillis();
        for (Iterator<SessionService> each = rooms.values().iterator(); each.hasNext(); ) {
            SessionService room = each.next();
            guard(() -> room.tick(now)).run();
            if (room.expired(now)) each.remove();
        }
        if (++ticks % PUBLISH_TICKS == 0) publish();
    }

    /** 목록이 달라졌을 때만 고르고 있는 사람들에게 알린다. */
    private void publish() {
        String list = list();
        if (list.equals(published)) return;
        published = list;
        for (WebServer.Connection each : waiting) each.send(list);
    }

    private String list() {
        List<Json> open = new ArrayList<>();
        for (SessionService room : rooms.values()) if (room.people() > 0) open.add(room.summary());
        return Json.of("rooms").put("rooms", open).toString();
    }

    // ---------------------------------------------------------------- 들고 나기

    void hello(WebServer.Connection connection) {
        connection.send(catalog);
        wait(connection);
    }

    private void wait(WebServer.Connection connection) {
        connection.session = null;
        waiting.add(connection);
        connection.send(list());
    }

    void close(WebServer.Connection connection) {
        waiting.remove(connection);
        if (connection.session != null) connection.session.leave(connection, false);
    }

    void command(WebServer.Connection connection, String verb, String rest) {
        // 다른 탭에 자리를 내준 접속은 다시 고르는 사람이 된다.
        if (connection.session != null && connection.member == null) wait(connection);
        if (connection.session == null) {
            choose(connection, verb, rest);
        } else if (verb.equals("leave")) {
            connection.session.leave(connection, true);
            wait(connection);
        } else if (verb.equals("shutdown")) {
            shutdown(connection);
        } else {
            connection.session.command(connection.member, verb, rest);
        }
    }

    /** 방장만 게임을 끝낼 수 있다. 방에 있던 사람은 모두 방 고르는 화면으로 나간다. */
    private void shutdown(WebServer.Connection connection) {
        SessionService room = connection.session;
        if (!room.isHost(connection.member)) return;
        rooms.remove(room.id);
        for (WebServer.Connection each : room.shut()) wait(each);
    }

    private void choose(WebServer.Connection connection, String verb, String rest) {
        String[] part = rest.split(" ", 2);
        if (verb.equals("setup")) {
            connection.setup = part[0];
            connection.name = part.length > 1 ? part[1] : "";
        } else if (verb.equals("create")) {
            create(connection, SessionService.number(part[0], 0), part.length > 1 ? part[1].trim() : "");
        } else if (verb.equals("enter")) {
            enter(connection, rooms.get(rest.trim()));
        }
    }

    private void create(WebServer.Connection connection, int template, String title) {
        if (rooms.size() >= MAX_ROOMS) {
            connection.send(Json.of("full").put("most", MAX_ROOMS));
            return;
        }
        String name = title.isEmpty() ? "untitled" : title.substring(0, Math.min(MAX_TITLE, title.length())), id;
        do id = Integer.toString(random.nextInt(36 * 36 * 36 * 36 * 36), 36); while (rooms.containsKey(id));
        SessionService room = new SessionService(id, name, Template.of(template));
        rooms.put(id, room);
        enter(connection, room);
    }

    private void enter(WebServer.Connection connection, SessionService room) {
        if (room == null) {
            connection.send(Json.of("gone"));
            return;
        }
        waiting.remove(connection);
        connection.session = room;
        room.join(connection, connection.token, connection.setup, connection.name);
    }
}
