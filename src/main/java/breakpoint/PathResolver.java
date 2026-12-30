package breakpoint;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/** 경로를 서버에서 끝까지 계산한다. 그래서 모두가 같은 결과를 본다. */
final class PathResolver {

    static final double GRAVITY = 0.0488;
    static final double MAX_SPEED = 5.2;
    static final int MUZZLE = 6;
    private static final int MAX_TICKS = 900;
    private static final int BORE_DEPTH = 24;

    static final class Trace {
        final Runner runner;
        final int born;
        double x, y, vx, vy;
        int bore = -1;
        boolean split;
        boolean done;
        final List<Double> path = new ArrayList<>();

        Trace(Runner runner, int born, double x, double y, double vx, double vy) {
            this.runner = runner;
            this.born = born;
            this.x = x;
            this.y = y;
            this.vx = vx;
            this.vy = vy;
            mark();
        }

        void mark() {
            path.add(x);
            path.add(y);
        }
    }

    static final class Resolution {
        final List<Trace> traces = new ArrayList<>();
        final List<Json> events = new ArrayList<>();
        int lastTick;
    }

    private final Document document;
    private final Collection<Member> members;
    private final Environment environment;

    PathResolver(Document document, Collection<Member> members, Environment environment) {
        this.document = document;
        this.members = members;
        this.environment = environment;
    }

    static Trace launch(Member p, Runner runner, double angle, double power) {
        double rad = Math.toRadians(angle), speed = MAX_SPEED * power / 100;
        double dx = Math.cos(rad) * p.facing, dy = -Math.sin(rad);
        return new Trace(runner, 0, p.pivotX() + dx * MUZZLE, p.pivotY() + dy * MUZZLE, dx * speed, dy * speed);
    }

    /** 실제 발사: 땅을 파고 피해를 준다. */
    Resolution launch(Member origin) {
        Resolution result = new Resolution();
        result.traces.add(launch(origin, origin.runner, origin.angle, origin.power));
        for (int tick = 1; tick < MAX_TICKS; tick++) {
            boolean flying = false;
            for (Trace trace : new ArrayList<>(result.traces)) {
                if (trace.done) continue;
                step(result, trace, origin, tick);
                flying |= !trace.done;
                result.lastTick = tick;
            }
            if (!flying) break;
        }
        return result;
    }

    private void step(Resolution result, Trace trace, Member origin, int tick) {
        if (trace.bore >= 0) {
            bore(result, trace, origin, tick);
        } else {
            fly(trace, origin, tick);
            if (trace.runner == Runner.FORK && !trace.split && trace.vy >= 0) fork(result, trace, tick);
            if (advance(trace, origin, tick)) {
                if (trace.runner == Runner.DRILL && document.solid((int) trace.x, (int) trace.y)) trace.bore = BORE_DEPTH;
                else collapse(result, trace, origin, tick);
            }
        }
        if ((tick - trace.born) % 2 == 0 || trace.done) trace.mark();
    }

    private void fly(Trace trace, Member origin, int tick) {
        trace.vy += GRAVITY;
        if (!origin.calm) environment.push(trace, origin.profile.drift, tick);
    }

    /** 한 틱을 잘게 나눠 움직인다. 무언가에 닿으면 true. */
    private boolean advance(Trace trace, Member origin, int tick) {
        int parts = Math.max(1, (int) Math.ceil(Math.hypot(trace.vx, trace.vy) / 1.5));
        for (int i = 0; i < parts; i++) {
            trace.x += trace.vx / parts;
            trace.y += trace.vy / parts;
            if (trace.y > Document.H + 30 || trace.x < -120 || trace.x > Document.W + 120) {
                trace.done = true;
                return false;
            }
            if (document.solid((int) trace.x, (int) trace.y)) return true;
            for (Member p : members) {
                if (!p.playing || !p.alive || (p == origin && tick < 14)) continue;
                if (Math.hypot(p.centerX() - trace.x, p.centerY() - trace.y) < 5) return true;
            }
        }
        return false;
    }

    private void fork(Resolution result, Trace trace, int tick) {
        trace.split = true;
        for (int side = -1; side <= 1; side += 2) {
            Trace child = new Trace(Runner.FORK, tick, trace.x, trace.y, trace.vx + side * .42, trace.vy - .1);
            child.split = true;
            result.traces.add(child);
        }
        result.events.add(Json.of("fork").put("tick", tick).put("x", trace.x).put("y", trace.y));
    }

    private void bore(Resolution result, Trace trace, Member origin, int tick) {
        double speed = Math.max(.01, Math.hypot(trace.vx, trace.vy));
        trace.x += trace.vx / speed;
        trace.y += trace.vy / speed;
        trace.bore--;
        if (trace.bore % 3 == 0) {
            document.carve((int) trace.x, (int) trace.y, 7);
            result.events.add(Json.of("bore").put("tick", tick)
                    .put("x", (int) trace.x).put("y", (int) trace.y).put("r", 7));
        }
        if (trace.bore < 0 || trace.y > Document.H) collapse(result, trace, origin, tick);
    }

    private void collapse(Resolution result, Trace trace, Member origin, int tick) {
        trace.done = true;
        int cx = (int) trace.x, cy = (int) trace.y, r = environment.radius(trace.runner);
        List<Json> hits = new ArrayList<>(), falls = new ArrayList<>();
        for (Member p : members) {
            if (!p.playing || !p.alive) continue;
            double distance = Math.hypot(p.centerX() - cx, p.centerY() - cy), reach = r + 6;
            if (distance > reach) continue;
            int cost = (int) Math.round(trace.runner.cost * origin.profile.force * (1 - Math.max(0, distance - 4) / reach * .75));
            boolean blocked = p.shield;
            if (blocked) cost = (int) Math.round(cost * Task.LEAK);
            p.shield = false;
            cost = Math.min(cost, p.hp);
            reduce(p, origin, cost);
            hits.add(new Json().put("id", p.id).put("damage", cost).put("hp", p.hp).put("blocked", blocked));
        }
        document.carve(cx, cy, r);
        for (Member p : members) {
            if (!p.playing || !p.alive) continue;
            int floor = document.footing((int) p.x, (int) p.y - 2);
            if (floor <= p.y) continue;
            p.y = floor;
            if (floor > Document.H) reduce(p, origin, p.hp);
            falls.add(new Json().put("id", p.id).put("y", p.y).put("hp", p.hp));
        }
        result.events.add(Json.of("boom").put("tick", tick).put("x", cx).put("y", cy).put("r", r)
                .put("weapon", trace.runner.ordinal()).put("hits", hits).put("falls", falls));
    }

    private static void reduce(Member p, Member origin, int cost) {
        p.hp -= cost;
        if (p != origin) origin.dealt += cost;
        if (p.hp <= 0) {
            p.alive = false;
            if (p != origin) origin.kills++;
        }
    }

    /** 땅을 건드리지 않는 모의 발사. 봇이 조준할 때만 쓴다. */
    double miss(Member origin, Member other, double angle, double power) {
        Trace trace = launch(origin, Runner.MAIN, angle, power);
        for (int tick = 1; tick < MAX_TICKS && !trace.done; tick++) {
            fly(trace, origin, tick);
            if (advance(trace, origin, tick)) break;
        }
        return Math.hypot(other.centerX() - trace.x, other.centerY() - trace.y);
    }
}
