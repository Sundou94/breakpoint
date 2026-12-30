package breakpoint;

import java.util.Random;

/** 실행 환경. 외부 요인을 서버가 정하므로 결과는 누구 화면에서나 똑같다. */
final class Environment {

    enum Kind { CLEAR, GALE, RAIN, SNOW, FOG, TYPHOON }

    /** 바람 1이 1초 동안 미는 거리. */
    private static final double WIND = 3;
    private static final double EYE_REACH = 90;
    private static final double EYE_PULL = 0.35;

    /** 어느 한때의 값. */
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

        /** 넘어가는 동안 밀려서 내려앉는 자리를 정한다. */
        double[] settle(double x, double y, int millis) {
            double toX = x + wind * WIND * millis / 1000, toY = y;
            if (kind == Kind.TYPHOON && Math.hypot(eyeX - toX, eyeY - toY) < EYE_REACH) {
                toX += (eyeX - toX) * EYE_PULL;
                toY += (eyeY - toY) * EYE_PULL;
            }
            return new double[] {Math.max(4, Math.min(Document.W - 4, toX)), Math.max(4, Math.min(Document.H - 4, toY))};
        }

        /** 젖으면 조금 더 넓게, 눈이 쌓이면 조금 덜 지워진다. */
        int radius() {
            return kind == Kind.SNOW ? Runner.RADIUS * 4 / 5 : kind == Kind.RAIN ? Runner.RADIUS * 6 / 5 : Runner.RADIUS;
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
        air = new Air(kind, wind, 100 + random.nextInt(Document.W - 200), 60 + random.nextInt(Document.H - 120));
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
