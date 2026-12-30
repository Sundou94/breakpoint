package breakpoint;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** 열린 방 목록. 모든 방이 스레드 하나를 나눠 쓰므로 잠금이 필요 없다. */
final class Rooms {

    static final int MAX_ROOMS = 20;
    static final int TICK_MILLIS = 33;

    private final ScheduledExecutorService loop = Executors.newSingleThreadScheduledExecutor();
    private final Map<Integer, Arena> arenas = new TreeMap<>();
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
            while (arenas.containsKey(id)) id++;
        }
        Arena arena = arenas.get(id);
        if (arena == null) {
            if (arenas.size() >= MAX_ROOMS) {
                connection.send(Json.of("full").put("text", "방이 가득 참. 열린 방에 들어가야 함"));
                return;
            }
            arena = new Arena(id);
            arenas.put(id, arena);
        }
        arena.join(connection, token, name);
        publish();
    }

    String listing() {
        return listing;
    }

    private void tick() {
        for (Arena arena : new ArrayList<>(arenas.values())) {
            arena.tick();
            if (arena.isEmpty()) arenas.remove(arena.id);
        }
        publish();
    }

    private void publish() {
        List<Json> open = new ArrayList<>();
        for (Arena arena : arenas.values()) open.add(arena.summary());
        listing = new Json().put("rooms", open).toString();
    }
}
