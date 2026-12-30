package breakpoint;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/** 경로를 서버에서 한 틱씩 계산한다. 그래서 모두가 같은 결과를 본다. */
final class PathResolver {

    static final double GRAVITY = 0.0488;
    static final double MAX_SPEED = 5.2;
    static final int MUZZLE = 6;
    private static final int MAX_TICKS = 900;
    /** 한 사람이 한꺼번에 띄울 수 있는 수. */
    private static final int MAX_FLYING = 15;
    /** 자리가 바뀐 사람은 한동안 다시 바뀌지 않는다. */
    private static final int SETTLE_MILLIS = 5_000;
    private static final int BORE_DEPTH = 24;
    /** 떠난 직후에는 자기 자신에게 닿지 않는다. */
    private static final int CLEAR_TICKS = 14;

    static final class Trace {
        final int id;
        final Member origin;
        final Runner runner;
        final Environment.Air air;
        final double drift;
        double x, y, vx, vy;
        int age;
        int bore = -1;
        boolean split;
        /** 터질 때 둘레를 멈춰 세운다. */
        boolean suspend;
        boolean done;

        Trace(int id, Member origin, Runner runner, Environment.Air air, double x, double y, double vx, double vy) {
            this.id = id;
            this.origin = origin;
            this.runner = runner;
            this.air = air;
            this.drift = origin.calmUntil > System.currentTimeMillis() ? 0 : origin.profile.drift;
            this.x = x;
            this.y = y;
            this.vx = vx;
            this.vy = vy;
        }

        /** 받은 쪽은 이 값에서 출발해 같은 식으로 스스로 그린다. */
        Json describe() {
            return Json.of("shell").put("id", id).put("by", origin.id).put("weapon", runner.ordinal())
                    .put("x", x).put("y", y).put("vx", (int) Math.round(vx * 10_000)).put("vy", (int) Math.round(vy * 10_000))
                    .put("age", age).put("drift", drift).put("weather", air.kind.name()).put("wind", air.wind)
                    .put("eyeX", air.eyeX).put("eyeY", air.eyeY);
        }
    }

    private final Document document;
    private final Collection<Member> members;
    final List<Trace> traces = new ArrayList<>();
    final List<Json> events = new ArrayList<>();
    private int nextId = 1;

    PathResolver(Document document, Collection<Member> members) {
        this.document = document;
        this.members = members;
    }

    private static Trace aim(int id, Member p, Runner runner, Environment.Air air, double angle, double power, int facing) {
        double rad = Math.toRadians(angle), speed = MAX_SPEED * power / 100;
        double dx = Math.cos(rad) * facing, dy = -Math.sin(rad);
        return new Trace(id, p, runner, air, p.pivotX() + dx * MUZZLE, p.pivotY() + dy * MUZZLE, dx * speed, dy * speed);
    }

    void launch(Member origin, Environment.Air air) {
        if (traces.stream().filter(trace -> trace.origin == origin).count() >= MAX_FLYING) return;
        Trace trace = aim(nextId++, origin, origin.runner, air, origin.angle, origin.power, origin.facing);
        if (origin.runner != Runner.REBASE) {
            trace.suspend = origin.armed;
            origin.armed = false;
        }
        add(trace);
    }

    private void add(Trace trace) {
        traces.add(trace);
        events.add(trace.describe());
    }

    void step(long now) {
        for (Trace trace : new ArrayList<>(traces)) {
            trace.age++;
            if (trace.bore >= 0) {
                bore(trace, now);
                continue;
            }
            fly(trace);
            if (trace.runner == Runner.FORK && !trace.split && trace.vy >= 0) fork(trace);
            if (!advance(trace, true)) continue;
            if (trace.runner == Runner.DRILL && document.solid((int) trace.x, (int) trace.y)) trace.bore = BORE_DEPTH;
            else if (trace.runner == Runner.REBASE) rebase(trace, now);
            else collapse(trace, now);
        }
        traces.removeIf(trace -> trace.done || trace.age > MAX_TICKS);
    }

    private static void fly(Trace trace) {
        trace.vy += GRAVITY;
        trace.air.push(trace);
    }

    /** 한 틱을 잘게 나눠 움직인다. 무언가에 닿으면 true. */
    private boolean advance(Trace trace, boolean live) {
        int parts = Math.max(1, (int) Math.ceil(Math.hypot(trace.vx, trace.vy) / 1.5));
        for (int i = 0; i < parts; i++) {
            trace.x += trace.vx / parts;
            trace.y += trace.vy / parts;
            if (trace.y > Document.H + 30 || trace.x < -120 || trace.x > Document.W + 120) {
                trace.done = true;
                return false;
            }
            if (document.solid((int) trace.x, (int) trace.y)) return true;
            if (!live) continue;
            for (Member p : members) {
                if (!p.alive || (p == trace.origin && trace.age < CLEAR_TICKS)) continue;
                if (Math.hypot(p.centerX() - trace.x, p.centerY() - trace.y) < 5) return true;
            }
        }
        return false;
    }

    private void fork(Trace trace) {
        trace.split = true;
        for (int side = -1; side <= 1; side += 2) {
            Trace child = new Trace(nextId++, trace.origin, Runner.FORK, trace.air, trace.x, trace.y, trace.vx + side * .42, trace.vy - .1);
            child.split = true;
            child.age = trace.age;
            add(child);
        }
    }

    private void bore(Trace trace, long now) {
        double speed = Math.max(.01, Math.hypot(trace.vx, trace.vy));
        trace.x += trace.vx / speed;
        trace.y += trace.vy / speed;
        trace.bore--;
        if (trace.bore % 3 == 0) {
            document.carve((int) trace.x, (int) trace.y, 7, now);
            events.add(Json.of("bore").put("id", trace.id).put("x", (int) trace.x).put("y", (int) trace.y).put("r", 7));
        }
        if (trace.bore < 0 || trace.y > Document.H) collapse(trace, now);
    }

    /**
     * 낸 사람이 닿은 자리로 옮겨 간다. 누군가에게 닿았으면 둘이 자리를 바꾼다.
     * 낸 사람이 쓰러졌거나 멈춰 있거나, 가까이에 설 자리가 없으면 아무 일도 없다.
     */
    private void rebase(Trace trace, long now) {
        trace.done = true;
        Member self = trace.origin, other = null;
        int cx = (int) trace.x, cy = (int) trace.y;
        events.add(Json.of("boom").put("id", trace.id).put("by", self.id).put("x", cx).put("y", cy).put("r", 0)
                .put("hits", new ArrayList<>()).put("held", new ArrayList<>()));
        if (!self.alive || self.suspendedUntil > now) return;
        for (Member p : members) {
            boolean free = p.alive && p != self && p.guardUntil <= now && p.suspendedUntil <= now && p.settledUntil <= now;
            if (free && Math.hypot(p.centerX() - trace.x, p.centerY() - trace.y) < 6) other = p;
        }
        if (other == null) {
            int[] spot = document.nearest(cx, cy);
            if (spot != null) move(self, spot[0], spot[1]);
            return;
        }
        double x = self.x, y = self.y;
        move(self, other.x, other.y);
        move(other, x, y);
        other.settledUntil = now + SETTLE_MILLIS;
        other.foe = self;
        other.foeAt = now;
    }

    private void move(Member p, double x, double y) {
        p.x = x;
        p.y = y;
        p.fallSpeed = 0;
        p.touched = true;
        events.add(Json.of("rebase").put("id", p.id).put("x", x).put("y", y));
    }

    private void collapse(Trace trace, long now) {
        trace.done = true;
        int cx = (int) trace.x, cy = (int) trace.y, r = trace.air.radius(trace.runner);
        List<Json> hits = new ArrayList<>();
        List<Integer> held = new ArrayList<>();
        for (Member p : members) {
            if (!p.alive) continue;
            double distance = Math.hypot(p.centerX() - cx, p.centerY() - cy), reach = r + 6;
            if (trace.suspend && p != trace.origin && distance <= Task.SUSPEND_REACH && p.guardUntil <= now && p.immuneUntil <= now) {
                p.suspendedUntil = now + Task.SUSPEND_MILLIS;
                p.immuneUntil = p.suspendedUntil + Task.IMMUNE_MILLIS;
                p.moving = 0;
                held.add(p.id);
            }
            if (distance > reach + 10) continue;
            // 발밑이 무너져 떨어지는 것도 이 사람 몫으로 친다.
            if (p != trace.origin) {
                p.foe = trace.origin;
                p.foeAt = now;
            }
            if (distance > reach || p.guardUntil > now) continue;
            int cost = (int) Math.round(trace.runner.cost * trace.origin.profile.force * (1 - Math.max(0, distance - 4) / reach * .75));
            boolean blocked = p.shield;
            if (blocked) cost = (int) Math.round(cost * Task.LEAK);
            p.shield = false;
            cost = Math.min(cost, p.hp);
            p.hp -= cost;
            hits.add(new Json().put("id", p.id).put("damage", cost).put("hp", p.hp).put("blocked", blocked));
        }
        document.carve(cx, cy, r, now);
        events.add(Json.of("boom").put("id", trace.id).put("by", trace.origin.id).put("x", cx).put("y", cy).put("r", r).put("hits", hits).put("held", held));
    }

    /** 아무것도 건드리지 않고 미리 계산해, 상대에게서 얼마나 빗나가는지 잰다. */
    double miss(Member origin, Member other, Environment.Air air, double angle, double power, int facing) {
        Trace trace = aim(0, origin, Runner.MAIN, air, angle, power, facing);
        while (trace.age++ < MAX_TICKS && !trace.done) {
            fly(trace);
            if (advance(trace, false)) break;
            if (Math.hypot(other.centerX() - trace.x, other.centerY() - trace.y) < 5) return 0;
        }
        return Math.hypot(other.centerX() - trace.x, other.centerY() - trace.y);
    }
}
