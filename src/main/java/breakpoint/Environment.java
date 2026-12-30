package breakpoint;

import java.util.Random;

/** 실행 환경. 외부 요인을 서버가 정하므로 결과는 누구 화면에서나 똑같다. */
final class Environment {

    enum Kind { CLEAR, GALE, RAIN, SNOW, FOG, TYPHOON }

    static final double WIND = 0.0012;
    static final double EYE_REACH = 80;
    private static final double EYE_PULL = 0.046;
    private static final int EYE_TICKS = 420;

    /** 어느 한때의 값. 날아가는 동안에는 떠날 때의 값을 그대로 쓴다. */
    static final class Air {
        final Kind kind;
        final int wind;
        final double eyeX, eyeY;

        Air(Kind kind, int wind, double eyeX, double eyeY) {
            this.kind = kind;
            this.wind = wind;
            this.eyeX = eyeX;
            this.eyeY = eyeY;
        }

        /** 값 하나를 한 틱만큼 옮긴다. */
        void push(PathResolver.Trace trace) {
            trace.vx += wind * WIND * trace.drift;
            if (kind != Kind.TYPHOON || trace.age > EYE_TICKS) return;
            double dx = eyeX - trace.x, dy = eyeY - trace.y, distance = Math.hypot(dx, dy);
            if (distance > EYE_REACH || distance < 1) return;
            double pull = EYE_PULL * (1 - distance / EYE_REACH) * trace.drift / distance;
            trace.vx += (dx * .55 - dy) * pull;
            trace.vy += (dy * .55 + dx) * pull;
        }

        /** 젖으면 조금 더 넓게, 눈이 쌓이면 조금 덜 지워진다. */
        int radius(Runner runner) {
            return kind == Kind.SNOW ? runner.radius * 4 / 5 : kind == Kind.RAIN ? runner.radius * 6 / 5 : runner.radius;
        }

        Json describe() {
            return Json.of("env").put("weather", kind.name()).put("wind", wind).put("eyeX", eyeX).put("eyeY", eyeY);
        }
    }

    private final Random random;
    private final Kind[] script;
    private int changes;
    private int holds;
    Air air = new Air(Kind.CLEAR, 0, 0, 0);

    /** script가 비어 있지 않으면 그 순서대로만 바뀐다. 시험하거나 하나로 고정할 때 쓴다. */
    Environment(Random random, String script) {
        this.random = random;
        String[] names = script.isEmpty() ? new String[0] : script.toUpperCase().split(",");
        this.script = new Kind[names.length];
        for (int i = 0; i < names.length; i++) this.script[i] = Kind.valueOf(names[i].trim());
    }

    /** 외부 요인을 새로 정한다. 종류가 바뀌었으면 true. */
    boolean shift() {
        Kind kind = air.kind;
        if (holds-- <= 0) {
            kind = pick();
            changes++;
            holds = 1 + random.nextInt(2);
        }
        int side = random.nextBoolean() ? 1 : -1, wind = random.nextInt(11) - 5;
        if (kind == Kind.TYPHOON) wind = side * (7 + random.nextInt(4));
        else if (kind == Kind.GALE) wind = side * (6 + random.nextInt(3));
        boolean changed = kind != air.kind;
        air = new Air(kind, wind, 100 + random.nextInt(Document.W - 200), 30 + random.nextInt(Document.H / 2));
        return changed;
    }

    private Kind pick() {
        if (script.length > 0) return script[changes % script.length];
        Kind next;
        do {
            next = Kind.values()[random.nextInt(Kind.values().length)];
        } while (next == air.kind);
        return next;
    }
}
