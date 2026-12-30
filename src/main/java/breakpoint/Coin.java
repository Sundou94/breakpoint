package breakpoint;

/** 길에 놓인 것 하나. 지나가면 줍는다. */
final class Coin {

    enum Kind { GOLD, ROUNDS, POINTER, COLLECTOR }

    /** 이만큼 가까우면 줍는다. */
    static final double REACH = 7;

    final int id;
    final Kind kind;
    final double x, y;
    /** 쓰러진 자리에 떨어진 것은 잠깐 뒤부터 주울 수 있다. */
    final long readyAt;

    Coin(int id, Kind kind, double x, double y, long readyAt) {
        this.id = id;
        this.kind = kind;
        this.x = x;
        this.y = y;
        this.readyAt = readyAt;
    }

    Json describe() {
        return new Json().put("id", id).put("kind", kind.ordinal()).put("x", x).put("y", y);
    }
}
