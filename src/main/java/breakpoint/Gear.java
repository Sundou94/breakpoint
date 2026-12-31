package breakpoint;

/** 실행 구성 하나의 성능. 직업마다 다를 수 있다. */
final class Gear {

    final int cost;
    /** 같은 것을 다시 쓸 때까지 걸리는 시간. */
    final int rest;
    /** 한 걸음(1/60초)에 가는 거리와, 끝까지 가는 거리. */
    final double speed;
    final double reach;
    /** 시작할 때 든 수, 가장 많이 들 수 있는 수, 하나 주울 때 느는 수. */
    final int start, most, found;

    Gear(int cost, int rest, double speed, double reach, int start, int most, int found) {
        this.cost = cost;
        this.rest = rest;
        this.speed = speed;
        this.reach = reach;
        this.start = start;
        this.most = most;
        this.found = found;
    }
}
