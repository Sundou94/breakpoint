package breakpoint;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/** 불렀을 때만 들어와 대신 움직이는 워커. 일부러 조금 틀리게 고른다. */
final class Worker {

    private final Random random = new Random();
    private int wantedAngle;
    private int wantedPower;
    private long walkUntil;
    private long goAt;
    private int climb;

    /** 한 틱만큼 움직인다. 낼 때가 되면 true. */
    boolean step(Member self, List<Member> members, PathResolver resolver, Environment.Air air, long now) {
        if (now < walkUntil) return false;
        self.moving = 0;
        if (goAt == 0) {
            if (self.grounded && plan(self, members, resolver, air)) goAt = now + 1700 + random.nextInt(1300);
            else walk(self, members, now);
            return false;
        }
        int gap = wantedAngle - self.angle;
        if (gap != 0) self.angle += Math.abs(gap) > 1 ? Integer.signum(gap) * 2 : gap;
        long left = goAt - now;
        if (left < 1000) self.power = clamp((int) (wantedPower * (1 - left / 1000.0)), 0, wantedPower);
        self.touched = true;
        if (left > 0 || self.angle != wantedAngle) return false;
        goAt = 0;
        walk(self, members, now);
        return true;
    }

    /** 다시 시작하면 하던 생각을 버린다. */
    void forget() {
        goAt = 0;
        walkUntil = 0;
    }

    /** 너무 멀면 다가가고, 아니면 아무 데로나 비켜 선다. */
    private void walk(Member self, List<Member> members, long now) {
        Member near = nearest(self, members);
        climb = 0;
        if (near != null && Math.abs(near.x - self.x) > 130) self.moving = near.x > self.x ? 1 : -1;
        else self.moving = self.x < 60 ? 1 : self.x > Document.W - 60 ? -1 : random.nextBoolean() ? 1 : -1;
        if (near != null && Math.abs(near.y - self.y) > 90) climb = near.y > self.y ? 1 : -1;
        walkUntil = now + 500 + random.nextInt(1500);
    }

    private static Member nearest(Member self, List<Member> members) {
        Member best = null;
        for (Member p : members) {
            if (p == self || !p.alive) continue;
            if (best == null || Math.hypot(p.x - self.x, p.y - self.y) < Math.hypot(best.x - self.x, best.y - self.y)) best = p;
        }
        return best;
    }

    /** 가끔 뛰고(2), 높이가 많이 다르면 북마크로 옮긴다(-1, 1). 0이면 아무것도 안 한다. */
    int whim(long now) {
        if (now >= walkUntil) return 0;
        if (climb != 0 && random.nextInt(40) == 0) return climb;
        return random.nextInt(34) == 0 ? 2 : 0;
    }

    private boolean plan(Member self, List<Member> members, PathResolver resolver, Environment.Air air) {
        List<Member> others = new ArrayList<>();
        for (Member p : members) {
            if (p != self && p.alive) others.add(p);
        }
        if (others.isEmpty()) return false;
        others.sort((a, b) -> Double.compare(Math.hypot(a.x - self.x, a.y - self.y), Math.hypot(b.x - self.x, b.y - self.y)));
        Member other = others.get(random.nextInt(3) > 0 ? 0 : random.nextInt(others.size()));
        int facing = other.x >= self.x ? 1 : -1;
        double best = 60;
        for (int angle = 28; angle <= 84; angle += 4) {
            for (int power = 28; power <= 100; power += 4) {
                double miss = resolver.miss(self, other, air, angle, power, facing);
                if (miss >= best) continue;
                best = miss;
                wantedAngle = angle;
                wantedPower = power;
            }
        }
        if (best >= 60) return false;
        self.facing = facing;
        self.runner = Runner.values()[random.nextInt(5) == 0 ? 1 + random.nextInt(2) : 0];
        wantedAngle = clamp(wantedAngle + (int) Math.round(random.nextGaussian() * 1.5), 5, 89);
        wantedPower = clamp(wantedPower + (int) Math.round(random.nextGaussian() * 2.4), 10, 100);
        return true;
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
