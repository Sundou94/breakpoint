package breakpoint;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** 열린 방 목록. 모든 방이 스레드 하나를 나눠 쓰므로 잠금이 필요 없다. */
final class SessionRegistry {

    static final int MAX_ROOMS = 20;
    static final int TICK_MILLIS = 33;

    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private final Map<Integer, SessionService> sessions = new TreeMap<>();
    private volatile String listing = "{\"rooms\":[]}";

    void start() {
        loop.scheduleAtFixedRate(guard(this::tick), TICK_MILLIS, TICK_MILLIS, TimeUnit.MILLISECONDS);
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

    /** 있는 번호면 그 방으로, 0이면 새 방으로. 닫힌 방으로 돌아온 사람은 같은 번호로 다시 연다. */
    void join(WebServer.Connection connection, String token, int wanted, String name) {
        int id = wanted;
        if (id <= 0 || id > 9999) {
            id = 1;
            while (sessions.containsKey(id)) id++;
        }
        SessionService session = sessions.get(id);
        if (session == null) {
            if (sessions.size() >= MAX_ROOMS) {
                connection.send(Json.of("full").put("text", "방이 가득 참. 열린 방에 들어가야 함"));
                return;
            }
            session = new SessionService(id);
            sessions.put(id, session);
        }
        session.join(connection, token, name);
        publish();
    }

    String listing() {
        return listing;
    }

    private void tick() {
        for (SessionService session : new ArrayList<>(sessions.values())) {
            session.tick();
            if (session.isEmpty()) sessions.remove(session.id);
        }
        publish();
    }

    private void publish() {
        List<Json> open = new ArrayList<>();
        for (SessionService session : sessions.values()) open.add(session.summary());
        listing = new Json().put("rooms", open).toString();
    }
}
