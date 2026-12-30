package breakpoint;

import java.util.Random;

/** 실행 환경. 외부 요인을 서버가 정하므로 결과는 누구 화면에서나 똑같다. */
final class Environment {

    enum Kind { CLEAR, GALE, RAIN, SNOW, FOG, TYPHOON }

    static final double WIND = 0.0012;
    static final double EYE_REACH = 80;
    private static final double EYE_PULL = 0.046;
    private static final int EYE_TICKS = 420;

    private final Random random;
    private final Kind[] script;
    private int changes;
    private int turnsLeft;

    Kind kind = Kind.CLEAR;
    int wind;
    double eyeX, eyeY;

    /** script가 비어 있지 않으면 그 순서대로만 바뀐다. 시험하거나 날씨를 고정할 때 쓴다. */
    Environment(Random random, String script) {
        this.random = random;
        String[] names = script.isEmpty() ? new String[0] : script.toUpperCase().split(",");
        this.script = new Kind[names.length];
        for (int i = 0; i < names.length; i++) this.script[i] = Kind.valueOf(names[i].trim());
    }

    void reset() {
        changes = 0;
        turnsLeft = 0;
        kind = Kind.CLEAR;
    }

    /** 새 차례. 날씨가 바뀌었으면 true. */
    boolean nextTurn() {
        Kind before = kind;
        if (turnsLeft-- <= 0) {
            kind = pick();
            changes++;
            turnsLeft = 1 + random.nextInt(2);
        }
        int side = random.nextBoolean() ? 1 : -1;
        if (kind == Kind.TYPHOON) {
            wind = side * (7 + random.nextInt(4));
            eyeX = 100 + random.nextInt(Document.W - 200);
            eyeY = 24 + random.nextInt(40);
        } else if (kind == Kind.GALE) {
            wind = side * (6 + random.nextInt(3));
        } else {
            wind = random.nextInt(11) - 5;
        }
        return kind != before;
    }

    private Kind pick() {
        if (script.length > 0) return script[changes % script.length];
        Kind next;
        do {
            next = Kind.values()[random.nextInt(Kind.values().length)];
        } while (next == kind);
        return next;
    }

    /** 값 하나를 한 틱만큼 옮긴다. */
    void push(PathResolver.Trace trace, double drift, int tick) {
        trace.vx += wind * WIND * drift;
        if (kind != Kind.TYPHOON || tick > EYE_TICKS) return;
        double dx = eyeX - trace.x, dy = eyeY - trace.y, distance = Math.hypot(dx, dy);
        if (distance > EYE_REACH || distance < 1) return;
        double pull = EYE_PULL * (1 - distance / EYE_REACH) * drift / distance;
        trace.vx += (dx * .55 - dy) * pull;
        trace.vy += (dy * .55 + dx) * pull;
    }

    /** 비가 오면 땅이 질어 연료가 두 배로 든다. */
    int fuelCost() {
        return kind == Kind.RAIN || kind == Kind.TYPHOON ? 2 : 1;
    }

    /** 쌓인 눈은 폭발을 조금 삼킨다. */
    int radius(Runner runner) {
        return kind == Kind.SNOW ? runner.radius * 4 / 5 : runner.radius;
    }
}
