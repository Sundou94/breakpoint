package breakpoint;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Random;

/** 경로를 서버에서 한 걸음씩 계산한다. 그래서 모두가 같은 결과를 본다. */
final class PathResolver {

    /** 몸통 반지름. 이 안에 들어오면 닿은 것이다. */
    private static final double TOUCH = 4.6;
    private static final int MAX_FLYING = 24;
    /** 자리가 바뀐 사람은 한동안 다시 바뀌지 않는다. */
    private static final int SETTLE_MILLIS = 5_000;
    /** 소총이 흩어지는 정도(도). */
    private static final double SPREAD = 1.8;
    /** 수류탄이 내려앉은 뒤 터질 때까지. */
    private static final int FUSE_MILLIS = 350;

    static final class Trace {
        final int id;
        final Member origin;
        final Runner runner;
        final Gear gear;
        /** 떠날 때 들고 있던 금의 수. 색과 세기가 여기서 나온다. */
        final int gold;
        double x, y, vx, vy, left;
        /** 수류탄이 터질 때. 총알은 0. */
        long dueAt;
        int fly;
        boolean suspend, done;

        Trace(int id, Member origin, Runner runner, double x, double y) {
            this.id = id;
            this.origin = origin;
            this.runner = runner;
            this.gear = origin.profile.gear(runner);
            this.gold = origin.gold;
            this.x = x;
            this.y = y;
            this.left = gear.reach;
        }
    }

    private final Document document;
    private final Collection<Member> members;
    private final Random random = new Random();
    final List<Trace> traces = new ArrayList<>();
    final List<Json> events = new ArrayList<>();
    private int nextId = 1;

    PathResolver(Document document, Collection<Member> members) {
        this.document = document;
        this.members = members;
    }

    boolean launch(Member p, Runner runner, long now) {
        if (traces.stream().filter(trace -> trace.origin == p).count() >= MAX_FLYING) return false;
        Trace trace = new Trace(nextId++, p, runner, p.x, p.y);
        if (runner != Runner.REBASE) {
            trace.suspend = p.armed;
            p.armed = false;
        }
        double rad = Math.toRadians(p.angle + (runner == Runner.STREAM ? random.nextGaussian() * SPREAD : 0));
        if (runner == Runner.COLLECTOR) {
            double reach = Math.max(12, Math.min(p.distance, trace.gear.reach));
            trace.fly = (int) (300 + reach * 3);
            trace.x = Math.max(4, Math.min(Document.W - 4, p.x + Math.cos(rad) * reach));
            trace.y = Math.max(4, Math.min(Document.H - 4, p.y + Math.sin(rad) * reach));
            trace.dueAt = now + trace.fly + FUSE_MILLIS;
            events.add(Json.of("toss").put("id", trace.id).put("by", p.id).put("gold", trace.gold).put("x", p.x).put("y", p.y)
                    .put("toX", trace.x).put("toY", trace.y).put("fly", trace.fly).put("fuse", FUSE_MILLIS).put("r", Runner.RADIUS));
        } else {
            trace.vx = Math.cos(rad) * trace.gear.speed;
            trace.vy = Math.sin(rad) * trace.gear.speed;
            events.add(Json.of("shot").put("id", trace.id).put("by", p.id).put("kind", runner.ordinal()).put("gold", trace.gold).put("x", p.x).put("y", p.y)
                    .put("vx", (int) Math.round(trace.vx * 10_000)).put("vy", (int) Math.round(trace.vy * 10_000)));
        }
        traces.add(trace);
        return true;
    }

    /** 1/60초만큼. */
    void step(long now) {
        for (Trace trace : new ArrayList<>(traces)) {
            if (trace.runner == Runner.COLLECTOR) {
                if (now >= trace.dueAt) collapse(trace, Runner.RADIUS, now);
            } else advance(trace, now);
        }
        traces.removeIf(trace -> trace.done);
    }

    /** 잘게 나눠 움직인다. 벽이나 사람에 닿거나 끝까지 가면 끝난다. */
    private void advance(Trace trace, long now) {
        int parts = (int) Math.ceil(trace.gear.speed / 1.5);
        for (int i = 0; i < parts; i++) {
            double x = trace.x + trace.vx / parts, y = trace.y + trace.vy / parts;
            Member met = touching(trace, x, y);
            trace.left -= trace.gear.speed / parts;
            if (met == null && trace.left > 0 && !document.solid(x, y)) {
                trace.x = x;
                trace.y = y;
                continue;
            }
            finish(trace, met, x, y, now);
            return;
        }
    }

    /** 우리 편은 그대로 지나간다. */
    private Member touching(Trace trace, double x, double y) {
        for (Member p : members) {
            if (p.alive && !trace.origin.sides(p) && Math.hypot(p.x - x, p.y - y) < TOUCH) return p;
        }
        return null;
    }

    /** x, y는 닿은 자리다. 벽이면 그 글자가 깎인다. */
    private void finish(Trace trace, Member met, double x, double y, long now) {
        trace.done = true;
        List<Json> hits = new ArrayList<>();
        List<Object> chips = new ArrayList<>();
        if (trace.runner == Runner.REBASE) rebase(trace, met, now);
        else if (met != null) hurt(met, trace, trace.gear.cost, hits, now);
        else if (document.solid(x, y)) chips = document.chip(x, y, trace.gear.cost * worth(trace.gold), now);
        events.add(Json.of("end").put("id", trace.id).put("by", trace.origin.id).put("x", trace.x).put("y", trace.y)
                .put("met", met != null).put("chips", chips).put("hits", hits).put("held", hold(trace, now)));
    }

    /** 금이 하나 늘 때마다 4%씩 세진다. 스무 개면 1.8배다. */
    static double worth(int gold) {
        return 1 + Math.min(20, gold) * .04;
    }

    private void hurt(Member p, Trace trace, double base, List<Json> hits, long now) {
        if (p != trace.origin) {
            if (trace.origin.sides(p)) return;
            p.foe = trace.origin;
            p.foeAt = now;
        }
        if (p.guardUntil > now) return;
        int cost = (int) Math.round(base * worth(trace.gold)), kept = Math.min(p.shield, cost);
        p.shield -= kept;
        cost = Math.min(cost - kept, p.hp);
        p.hp -= cost;
        hits.add(new Json().put("id", p.id).put("damage", cost).put("hp", p.hp).put("blocked", kept).put("shield", p.shield));
    }

    /** 멈춰 세우는 것이 실렸으면 끝난 자리 둘레의 상대를 세운다. */
    private List<Integer> hold(Trace trace, long now) {
        List<Integer> held = new ArrayList<>();
        if (!trace.suspend) return held;
        for (Member p : members) {
            boolean near = Math.hypot(p.x - trace.x, p.y - trace.y) <= Task.SUSPEND_REACH;
            if (!p.alive || trace.origin.sides(p) || !near || p.guardUntil > now || p.immuneUntil > now) continue;
            p.suspendedUntil = now + Task.SUSPEND_MILLIS;
            p.immuneUntil = p.suspendedUntil + Task.IMMUNE_MILLIS;
            held.add(p.id);
        }
        return held;
    }

    /**
     * 낸 사람이 닿은 자리로 옮겨 간다. 누군가에게 닿았으면 둘이 자리를 바꾼다.
     * 낸 사람이 쓰러졌거나 멈춰 있거나, 가까이에 설 자리가 없으면 아무 일도 없다.
     */
    private void rebase(Trace trace, Member met, long now) {
        Member self = trace.origin;
        if (!self.alive || self.suspendedUntil > now) return;
        if (met == null) {
            double[] spot = document.nearest(trace.x, trace.y);
            if (spot != null) move(self, spot[0], spot[1]);
            return;
        }
        if (met.guardUntil > now || met.suspendedUntil > now || met.settledUntil > now) return;
        double x = self.x, y = self.y;
        move(self, met.x, met.y);
        move(met, x, y);
        met.settledUntil = now + SETTLE_MILLIS;
    }

    private void move(Member p, double x, double y) {
        p.x = x;
        p.y = y;
        p.touched = true;
        events.add(Json.of("place").put("id", p.id).put("x", x).put("y", y).put("why", "Rebase"));
    }

    private void collapse(Trace trace, int r, long now) {
        trace.done = true;
        List<Json> hits = new ArrayList<>();
        double reach = r + 6;
        for (Member p : members) {
            double distance = Math.hypot(p.x - trace.x, p.y - trace.y);
            if (p.alive && distance <= reach) hurt(p, trace, trace.gear.cost * (1 - Math.max(0, distance - 5) / reach * .75), hits, now);
        }
        int cx = (int) trace.x, cy = (int) trace.y;
        document.carve(cx, cy, r, now);
        events.add(Json.of("boom").put("id", trace.id).put("by", trace.origin.id).put("gold", trace.gold).put("x", cx).put("y", cy).put("r", r)
                .put("hits", hits).put("held", hold(trace, now)));
    }
}
